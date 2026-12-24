
const axios = require("axios");
const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const Trip = require("../models/Trip");
const sendBookingEmail = require("../utils/sendBookingEmail");

// ======================================================
// INITIALIZE PAYSTACK PAYMENT
// ======================================================

async function initializePayment(req, res) {
  try {
    const { bookingId } = req.body;

    if (!bookingId || !mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({
        message: "A valid booking ID is required.",
      });
    }

    const booking = await Booking.findById(bookingId);

    if (!booking) {
      return res.status(404).json({
        message: "Booking not found.",
      });
    }

    if (booking.paymentStatus === "paid") {
      return res.status(200).json({
        message: "This booking has already been paid for.",
        booking: {
          bookingReference: booking.bookingReference,
          paymentStatus: booking.paymentStatus,
          bookingStatus: booking.bookingStatus,
          totalAmount: booking.totalAmount,
        },
      });
    }

    if (
      booking.bookingStatus === "cancelled" ||
      booking.bookingStatus === "refund_required"
    ) {
      return res.status(400).json({
        message: "This booking cannot accept payment.",
      });
    }

    if (
      !booking.passengerEmail ||
      !process.env.PAYSTACK_SECRET_KEY ||
      !process.env.PAYSTACK_CALLBACK_URL
    ) {
      return res.status(400).json({
        message: "Passenger email or payment configuration is missing.",
      });
    }

    const totalAmount = Number(booking.totalAmount);

    if (!Number.isSafeInteger(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({
        message: "Invalid booking amount. Please contact support.",
      });
    }

    const amountInKobo = totalAmount * 100;

    if (!Number.isSafeInteger(amountInKobo)) {
      return res.status(400).json({
        message: "Invalid payment amount.",
      });
    }

    const response = await axios.post(
      "https://api.paystack.co/transaction/initialize",
      {
        email: booking.passengerEmail,
        amount: amountInKobo,
        currency: "NGN",
        callback_url: process.env.PAYSTACK_CALLBACK_URL,
        metadata: {
          bookingId: booking._id.toString(),
          bookingReference: booking.bookingReference,
        },
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    if (
      !response.data?.status ||
      !response.data?.data?.authorization_url ||
      !response.data?.data?.reference
    ) {
      return res.status(502).json({
        message: "Paystack could not initialize this payment.",
      });
    }

    return res.status(200).json({
      message: "Payment initialized successfully.",
      authorizationUrl: response.data.data.authorization_url,
      reference: response.data.data.reference,
    });

  } catch (error) {
    console.error(
      "Paystack initialization error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      message: "Unable to initialize payment. Please try again.",
    });
  }
}

// ======================================================
// BOOKING RESPONSE
// ======================================================

function getBookingResponse(booking) {
  return {
    bookingReference: booking.bookingReference,
    origin: booking.origin,
    destination: booking.destination,
    travelDate: booking.travelDate,
    departureTime: booking.departureTime,
    vehicleType: booking.vehicleType,
    numberOfPassengers: booking.numberOfPassengers,
    seatNumbers: booking.seatNumbers,
    totalAmount: booking.totalAmount,
    paymentStatus: booking.paymentStatus,
    bookingStatus: booking.bookingStatus,
    passengerName: booking.passengerName,
    passengerPhone: booking.passengerPhone,
    passengerEmail: booking.passengerEmail,
  };
}

// ======================================================
// SEND BOOKING EMAILS
// ======================================================

async function sendBookingEmails(booking) {
  if (!booking.passengerConfirmationEmailSent) {
    try {
      await sendBookingEmail.sendPassengerEmail(booking);

      booking.passengerConfirmationEmailSent = true;
      await booking.save();

      console.log("Passenger confirmation email sent.");

    } catch (error) {
      console.error("Passenger email failed:", error.message);
    }
  }

  if (!booking.adminNotificationEmailSent) {
    try {
      await sendBookingEmail.sendAdminEmail(booking);

      booking.adminNotificationEmailSent = true;
      await booking.save();

      console.log("Company notification email sent.");

    } catch (error) {
      console.error("Company notification failed:", error.message);
    }
  }
}

// ======================================================
// VERIFY PAYSTACK PAYMENT
// ======================================================

async function verifyPayment(req, res) {
  let session;

  try {
    const { reference } = req.params;

    if (!reference) {
      return res.status(400).json({
        message: "Payment reference is required.",
      });
    }

    if (!process.env.PAYSTACK_SECRET_KEY) {
      return res.status(500).json({
        message: "Payment configuration is missing.",
      });
    }

    // 1. Verify directly with Paystack.
    const response = await axios.get(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        },
      }
    );

    if (!response.data?.status || !response.data?.data) {
      return res.status(400).json({
        message: "Unable to retrieve payment verification details.",
      });
    }

    const transaction = response.data.data;

    if (
      transaction.status !== "success" ||
      transaction.reference !== reference
    ) {
      return res.status(400).json({
        message: "Payment has not been completed successfully.",
      });
    }

    // 2. Retrieve booking information.
    const bookingId = transaction.metadata?.bookingId;

    if (!bookingId || !mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({
        message: "Valid booking information is missing.",
      });
    }

    const existingBooking = await Booking.findById(bookingId);

    if (!existingBooking) {
      return res.status(404).json({
        message: "Booking not found.",
      });
    }

    if (
      transaction.metadata?.bookingReference !==
      existingBooking.bookingReference
    ) {
      return res.status(400).json({
        message: "Payment reference does not match the booking.",
      });
    }

    // 3. Verify exact amount and currency.
    const expectedAmount =
      Number(existingBooking.totalAmount) * 100;

    if (
      !Number.isSafeInteger(expectedAmount) ||
      expectedAmount <= 0 ||
      Number(transaction.amount) !== expectedAmount ||
      transaction.currency !== "NGN"
    ) {
      return res.status(400).json({
        message: "Payment amount or currency does not match the booking.",
      });
    }

    // 4. Handle previously verified payments.
    if (existingBooking.paymentStatus === "paid") {
      if (existingBooking.paystackReference !== reference) {
        return res.status(409).json({
          message: "This booking has already been paid using another transaction.",
        });
      }

      if (existingBooking.bookingStatus === "refund_required") {
        return res.status(200).json({
          message: "Payment received, but no seat was available. Refund review is required.",
          booking: getBookingResponse(existingBooking),
        });
      }

      if (existingBooking.bookingStatus === "confirmed") {
        return res.status(200).json({
          message: "Payment has already been verified.",
          booking: getBookingResponse(existingBooking),
        });
      }
    }

    if (
      existingBooking.bookingStatus === "cancelled"
    ) {
      return res.status(409).json({
        message: "This booking has been cancelled. Contact support regarding your payment.",
      });
    }

    // 5. Start MongoDB transaction.
    session = await mongoose.startSession();

    let result;

    await session.withTransaction(async () => {
      const booking = await Booking.findById(bookingId).session(session);

      if (!booking) {
        throw new Error("BOOKING_NOT_FOUND");
      }

      // Recheck inside transaction for idempotency.
      if (booking.paymentStatus === "paid") {
        if (booking.paystackReference !== reference) {
          throw new Error("DIFFERENT_PAYMENT_REFERENCE");
        }

        result = {
          type: booking.bookingStatus,
          booking,
        };

        return;
      }

      if (booking.bookingStatus === "cancelled") {
        throw new Error("BOOKING_CANCELLED");
      }

      if (!booking.tripId) {
        throw new Error("TRIP_NOT_FOUND");
      }

      // 6. Update Trip document to coordinate concurrent allocations.
      const trip = await Trip.findOneAndUpdate(
        {
          _id: booking.tripId,
          status: "scheduled",
        },
        {
          $inc: {
            seatAllocationVersion: 1,
          },
        },
        {
          new: true,
          session,
        }
      );

      if (!trip) {
        throw new Error("TRIP_UNAVAILABLE");
      }

      // 7. Retrieve seats belonging to confirmed paid bookings.
      const confirmedBookings = await Booking.find({
        tripId: trip._id,
        paymentStatus: "paid",
        bookingStatus: "confirmed",
        seatNumbers: { $exists: true, $ne: [] },
      }).session(session);

      const occupiedSeats = new Set();

      confirmedBookings.forEach((confirmedBooking) => {
        confirmedBooking.seatNumbers.forEach((seat) => {
          occupiedSeats.add(String(seat));
        });
      });

      // 8. Find available seats.
      const availableSeats = [];

      for (let seat = 1; seat <= trip.capacity; seat++) {
        const seatNumber = String(seat);

        if (!occupiedSeats.has(seatNumber)) {
          availableSeats.push(seatNumber);
        }
      }

      const passengerCount = Number(booking.numberOfPassengers);

      if (
        !Number.isInteger(passengerCount) ||
        passengerCount <= 0
      ) {
        throw new Error("INVALID_PASSENGER_COUNT");
      }

      // 9. Payment succeeded, but insufficient seats remain.
      if (availableSeats.length < passengerCount) {
        booking.paymentStatus = "paid";
        booking.bookingStatus = "refund_required";
        booking.paystackReference = reference;
        booking.seatNumbers = [];

        await booking.save({ session });

        result = {
          type: "refund_required",
          booking,
        };

        return;
      }

      // 10. Allocate seats only after successful payment.
      const assignedSeats = availableSeats.slice(0, passengerCount);

      booking.seatNumbers = assignedSeats;
      booking.paymentStatus = "paid";
      booking.bookingStatus = "confirmed";
      booking.paystackReference = reference;

      await booking.save({ session });

      result = {
        type: "confirmed",
        booking,
      };
    });

    await session.endSession();
    session = null;

    const booking = result.booking;

    // 11. Send emails only for confirmed bookings.
    if (result.type === "confirmed") {
      await sendBookingEmails(booking);

      return res.status(200).json({
        message: "Payment verified and seats successfully allocated.",
        booking: getBookingResponse(booking),
      });
    }

    if (result.type === "refund_required") {
      console.error(
        `REFUND REVIEW REQUIRED: ${booking.bookingReference}`
      );

      return res.status(200).json({
        message: "Payment succeeded, but no seats were available. Please contact Logistikus support for refund processing.",
        booking: getBookingResponse(booking),
      });
    }

    return res.status(200).json({
      message: "Payment has already been verified.",
      booking: getBookingResponse(booking),
    });

  }
  catch (error) {
    console.error(
      "Payment verification error:",
      error.response?.data || error.message
    );

    if (error.message === "BOOKING_NOT_FOUND") {
      return res.status(404).json({
        message: "Booking not found.",
      });
    }

    if (error.message === "BOOKING_CANCELLED") {
      return res.status(409).json({
        message: "This booking has been cancelled.",
      });
    }

    if (error.message === "DIFFERENT_PAYMENT_REFERENCE") {
      return res.status(409).json({
        message: "This booking has already been paid using another transaction.",
      });
    }

    if (
      error.message === "TRIP_NOT_FOUND" ||
      error.message === "TRIP_UNAVAILABLE"
    ) {
      return res.status(409).json({
        message: "The trip is no longer available. Contact support regarding your payment.",
      });
    }

    if (error.message === "INVALID_PASSENGER_COUNT") {
      return res.status(400).json({
        message: "Invalid passenger count.",
      });
    }

    return res.status(500).json({
      message: "Unable to verify payment or allocate seats. Please contact support if payment was deducted.",
    });

  } finally {
    if (session) {
      await session.endSession();
    }
  }
}

// ======================================================
// EXPORT CONTROLLERS
// ======================================================

module.exports = {
  initializePayment,
  verifyPayment,
};

const axios = require("axios");
const Booking = require("../models/Booking");
const sendBookingEmail = require("../utils/sendBookingEmail");

async function initializePayment(req, res) {
  try {
    const { bookingId } = req.body;

    if (!bookingId) {
      return res.status(400).json({
        message: "Booking ID is required.",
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

    // if (booking.paymentStatus === "paid") {
    //   return res.status(400).json({
    //     message: "This booking has already been paid for.",
    //   });
    // }

    if (
      !booking.passengerEmail ||
      !process.env.PAYSTACK_SECRET_KEY
    ) {
      return res.status(400).json({
        message: "Passenger email or payment configuration is missing.",
      });
    }

    const amount = Math.round(booking.totalAmount * 100);

    const response = await axios.post(
      "https://api.paystack.co/transaction/initialize",
      {
        email: booking.passengerEmail,
        amount,
        currency: "NGN",
        callback_url: process.env.PAYSTACK_CALLBACK_URL,
        // callback_url:

        // // "http://localhost:5173/payment-callback",
        //  "https://logistikustravels.com/payment-callback",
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

async function verifyPayment(req, res) {
  try {
    const { reference } = req.params;

    if (!reference) {
      return res.status(400).json({
        message: "Payment reference is required.",
      });
    }

    // Verify the transaction directly with Paystack.
    const response = await axios.get(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        },
      }
    );

    const transaction = response.data.data;

    if (transaction.status !== "success") {
      return res.status(400).json({
        message: "Payment has not been completed successfully.",
      });
    }

    // Find the associated booking.
    const bookingId = transaction.metadata?.bookingId;

    if (!bookingId) {
      return res.status(400).json({
        message: "Booking information is missing from the transaction.",
      });
    }

    const booking = await Booking.findById(bookingId);

    if (!booking) {
      return res.status(404).json({
        message: "Booking not found.",
      });
    }

    // Validate amount and currency.
    const expectedAmount = Math.round(
      booking.totalAmount * 100
    );

    if (
      Number(transaction.amount) !== expectedAmount ||
      transaction.currency !== "NGN"
    ) {
      return res.status(400).json({
        message: "Payment amount or currency does not match the booking.",
      });
    }

    // Validate booking reference.
    if (
      transaction.metadata?.bookingReference !==
      booking.bookingReference
    ) {
      return res.status(400).json({
        message: "Payment reference does not match the booking.",
      });
    }

    if (booking.paymentStatus === "paid") {
  if (booking.paystackReference !== reference) {
    return res.status(409).json({
      message: "This booking has already been paid using another transaction.",
    });
  }

  return res.status(200).json({
    message: "Payment has already been verified.",
    booking: {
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
    },
  });
}

    // Mark payment as successful.
    booking.paymentStatus = "paid";
    booking.bookingStatus = "confirmed";

    // Store the verified Paystack reference.
    booking.paystackReference = reference;

    await booking.save();

    // Send passenger confirmation independently.
    if (!booking.passengerConfirmationEmailSent) {
      try {
        console.log("Sending passenger confirmation email...");

        await sendBookingEmail.sendPassengerEmail(booking);

        booking.passengerConfirmationEmailSent = true;
        await booking.save();

        console.log("Passenger confirmation email sent.");
      } catch (emailError) {
        console.error(
          "Passenger email failed:",
          emailError.message
        );
      }
    }

    // Send company notification independently.
    if (!booking.adminNotificationEmailSent) {
      try {
        console.log("Sending company booking notification...");

        await sendBookingEmail.sendAdminEmail(booking);

        booking.adminNotificationEmailSent = true;
        await booking.save();

        console.log("Company notification email sent.");
      } catch (emailError) {
        console.error(
          "Company notification failed:",
          emailError.message
        );
      }
    }

    return res.status(200).json({
      message: "Payment verified successfully.",
      booking: {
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
      },
    });
  } catch (error) {
    console.error(
      "Payment verification error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      message: "Unable to verify payment. Please try again.",
    });
  }
}

module.exports = {
  initializePayment,
  verifyPayment,
};

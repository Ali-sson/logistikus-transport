
const Booking = require("../models/Booking");
const Trip = require("../models/Trip");
const crypto = require("crypto");
const mongoose = require("mongoose");

// ======================================================
// CHONG DOVETAIL EVENT COUPON
// ======================================================

const validateEventCoupon = (couponCode, trip) => {
  if (!couponCode) {
    return {
      valid: true,
      couponCode: "",
      discountPercentage: 0,
    };
  }

  if (couponCode !== "CHONG10") {
    return {
      valid: false,
      message: "Invalid coupon code.",
    };
  }

  // Both travel directions are eligible.
  const eligibleRoute =
    (trip.origin === "Kaduna" && trip.destination === "Abuja") ||
    (trip.origin === "Abuja" && trip.destination === "Kaduna");

  if (!eligibleRoute) {
    return {
      valid: false,
      message: "This coupon is not valid for the selected route.",
    };
  }

  // Compare the trip's calendar date.
  if (
    !trip.travelDate ||
    Number.isNaN(new Date(trip.travelDate).getTime())
  ) {
    return {
      valid: false,
      message: "The selected travel date is invalid.",
    };
  }

  const travelDate = new Date(trip.travelDate)
    .toISOString()
    .slice(0, 10);

  if (
    travelDate < "2026-12-24" ||
    travelDate > "2026-12-30"
  ) {
    return {
      valid: false,
      message: "CHONG10 is valid only for travel dates between 24 and 30 December 2026.",
    };
  }

  return {
    valid: true,
    couponCode: "CHONG10",
    discountPercentage: 10,
  };
};

// ======================================================
// CREATE A NEW BOOKING
// ======================================================

const createBooking = async (req, res) => {
  try {
    const {
      tripId,
      passengerName,
      passengerPhone,
      passengerEmail,
      numberOfPassengers,
      couponCode,
    } = req.body;

    // 1. Validate required information
    if (
      !tripId ||
      !passengerName?.trim() ||
      !passengerPhone?.trim() ||
      !passengerEmail?.trim() ||
      numberOfPassengers === undefined ||
      numberOfPassengers === null ||
      numberOfPassengers === ""
    ) {
      return res.status(400).json({
        message: "Please provide your trip ID and all passenger details.",
      });
    }

    // 2. Validate coupon input type
    if (
      couponCode !== undefined &&
      couponCode !== null &&
      typeof couponCode !== "string"
    ) {
      return res.status(400).json({
        message: "Invalid coupon code.",
      });
    }

    const normalizedCouponCode = (couponCode || "")
      .trim()
      .toUpperCase();

    // 3. Validate MongoDB trip ID
    if (!mongoose.isValidObjectId(tripId)) {
      return res.status(400).json({
        message: "The selected trip ID is invalid. Please select a trip again.",
      });
    }

    // 4. Retrieve scheduled trip
    const trip = await Trip.findById(tripId);

    if (!trip) {
      return res.status(404).json({
        message: "The selected trip could not be found. Please select another trip.",
      });
    }

    if (trip.status !== "scheduled") {
      return res.status(400).json({
        message: "This trip is no longer available for booking.",
      });
    }

    // 5. Validate passenger count
    const passengerCount = Number(numberOfPassengers);

    if (!Number.isInteger(passengerCount) || passengerCount < 1) {
      return res.status(400).json({
        message: "Number of passengers must be at least 1.",
      });
    }

    if (passengerCount > trip.capacity) {
      return res.status(400).json({
        message: `This vehicle can carry a maximum of ${trip.capacity} passengers.`,
      });
    }

    // 6. Validate passenger email
    const email = passengerEmail.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        message: "Please provide a valid email address.",
      });
    }

    // 7. Validate official fare
    const farePerPassenger = Number(trip.farePerPassenger);

    if (
      !Number.isFinite(farePerPassenger) ||
      farePerPassenger <= 0
    ) {
      return res.status(400).json({
        message: "The fare for this trip is invalid. Please contact support.",
      });
    }

    // 8. Calculate original fare
    const originalTotalAmount =
      farePerPassenger * passengerCount;

    if (
      !Number.isSafeInteger(originalTotalAmount) ||
      originalTotalAmount <= 0
    ) {
      return res.status(400).json({
        message: "Unable to calculate the booking amount.",
      });
    }

    // 9. Validate coupon against actual database trip
    const couponResult = validateEventCoupon(
      normalizedCouponCode,
      trip
    );

    if (!couponResult.valid) {
      return res.status(400).json({
        message: couponResult.message,
      });
    }

    // 10. Calculate discount
    const discountPercentage =
      couponResult.discountPercentage;

    const discountAmount =
      Math.round(
        originalTotalAmount * (discountPercentage / 100)
      );

    // 11. Calculate final payable amount
    const totalAmount =
      originalTotalAmount - discountAmount;

  

    if (
      !Number.isSafeInteger(totalAmount) ||
      totalAmount <= 0
    ) {
      return res.status(400).json({
        message: "Unable to calculate the final booking amount.",
      });
    }

    // 12. Retrieve existing bookings for this trip
    const existingBookings = await Booking.find({
      tripId: trip._id,
      bookingStatus: { $ne: "cancelled" },
    }).select("seatNumbers");

    // 13. Identify occupied seats
    const occupiedSeats = new Set(
      existingBookings.flatMap(
        (booking) => booking.seatNumbers || []
      )
    );

    // 14. Find available seats
    const availableSeats = [];

    for (let seat = 1; seat <= trip.capacity; seat++) {
      const seatNumber = String(seat);

      if (!occupiedSeats.has(seatNumber)) {
        availableSeats.push(seatNumber);
      }
    }

    if (availableSeats.length < passengerCount) {
      return res.status(409).json({
        message: "Not enough seats are available for this departure.",
      });
    }

    // 15. 
   // Pending bookings do not occupy seats.
// Seats are allocated only after successful payment verification.
const seatNumbers = [];

    // 16. Generate unique booking reference
    const bookingReference =
      "LOG-" +
      crypto.randomBytes(5).toString("hex").toUpperCase();

    // 17. Create booking
    const booking = await Booking.create({
      tripId: trip._id,
      bookingReference,

      passengerName: passengerName.trim(),
      passengerPhone: passengerPhone.trim(),
      passengerEmail: email,

      origin: trip.origin,
      destination: trip.destination,
      travelDate: trip.travelDate,
      departureTime: trip.departureTime,
      vehicleType: trip.vehicleType,

      farePerPassenger,
      numberOfPassengers: passengerCount,
      seatNumbers,

      couponCode: couponResult.couponCode,
      originalTotalAmount,
      discountPercentage,
      discountAmount,
      totalAmount,

      paymentStatus: "pending",
      bookingStatus: "pending",
    });

    // 18. Return booking details
    return res.status(201).json({
      message: "Booking created successfully. Payment is pending.",

      booking: {
        _id: booking._id,
        tripId: booking.tripId,
        bookingReference: booking.bookingReference,

        passengerName: booking.passengerName,
        passengerPhone: booking.passengerPhone,
        passengerEmail: booking.passengerEmail,

        origin: booking.origin,
        destination: booking.destination,
        travelDate: booking.travelDate,
        departureTime: booking.departureTime,
        vehicleType: booking.vehicleType,

        farePerPassenger: booking.farePerPassenger,
        numberOfPassengers: booking.numberOfPassengers,
        seatNumbers: booking.seatNumbers,

        couponCode: booking.couponCode,
        originalTotalAmount: booking.originalTotalAmount,
        discountPercentage: booking.discountPercentage,
        discountAmount: booking.discountAmount,
        totalAmount: booking.totalAmount,

        paymentStatus: booking.paymentStatus,
        bookingStatus: booking.bookingStatus,
      },
    });

  } catch (error) {
    console.error("Create booking error:", error);

    return res.status(500).json({
      message: "Unable to create booking. Please try again.",
    });
  }
};

// ======================================================
// GET ALL BOOKINGS FOR ADMIN DASHBOARD
// ======================================================

const getAllBookings = async (req, res) => {
  try {
    const bookings = await Booking.find()
      .sort({ createdAt: -1 })
      .populate(
        "tripId",
        "origin destination travelDate departureTime vehicleType"
      );

    return res.status(200).json({
      message: "Bookings retrieved successfully.",
      totalBookings: bookings.length,
      bookings,
    });

  } catch (error) {
    console.error("Get all bookings error:", error);

    return res.status(500).json({
      message: "Unable to retrieve bookings.",
    });
  }
};

module.exports = {
  createBooking,
  getAllBookings,
};

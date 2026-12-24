const calculateDecemberDiscount = (
  amount,
  travelDate,
  bookingDateInput = new Date()
) => {
  const getLagosDate = (date) => {
    const dateParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(date));

    const dateValues = {};

    dateParts.forEach(({ type, value }) => {
      dateValues[type] = value;
    });

    return `${dateValues.year}-${dateValues.month}-${dateValues.day}`;
  };

  const bookingDate = getLagosDate(bookingDateInput);
  const travelDateString = getLagosDate(travelDate);

  const validBookingDate =
    bookingDate >= "2026-12-23" &&
    bookingDate <= "2026-12-30";

  const validTravelDate =
    travelDateString >= "2026-12-24" &&
    travelDateString <= "2026-12-30";

  if (!validBookingDate || !validTravelDate) {
    return {
      originalAmount: amount,
      discountAmount: 0,
      discountPercentage: 0,
      totalAmount: amount,
    };
  }

  const discountAmount = Math.round(amount * 0.10);

  return {
    originalAmount: amount,
    discountAmount,
    discountPercentage: 10,
    totalAmount: amount - discountAmount,
  };
};

module.exports = calculateDecemberDiscount;
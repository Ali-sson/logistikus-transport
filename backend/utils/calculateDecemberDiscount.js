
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
    }).formatToParts(date);

    const dateValues = {};

    dateParts.forEach(({ type, value }) => {
      dateValues[type] = value;
    });

    return `${dateValues.year}-${dateValues.month}-${dateValues.day}`;
  };

  const bookingDate = getLagosDate(bookingDateInput);

  const travelDateString = new Date(travelDate)
    .toISOString()
    .slice(0, 10);

  const validBookingDate =
    bookingDate >= "2026-11-29" &&
    bookingDate <= "2026-12-07";

  const validTravelDate =
    travelDateString >= "2026-12-01" &&
    travelDateString <= "2026-12-07";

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

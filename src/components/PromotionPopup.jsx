
import { useEffect, useState } from "react";
import { X } from "lucide-react";

function PromotionPopup() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 1000);

    return () => clearTimeout(timer);
  }, []);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 px-3 py-4">

      <div className="relative w-1/2 max-w-2xl rounded-xl bg-white p-2 shadow-2xl">

        {/* Close button */}
        <button
          onClick={() => setIsOpen(false)}
          aria-label="Close promotion"
          className="absolute -right-2 -top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-gray-800 shadow-lg hover:bg-gray-200"
        >
          <X size={22} />
        </button>

        {/* Promotion flyer */}
        <img
          src="/images/Chongdovetail.webp"
          alt="Logistikus Travels December promotion: Enjoy 10% discount"
          className="max-h-[75vh] w-full rounded-lg object-contain"
           loading="lazy"
          decoding="async"
        />

        {/* Book now button */}
        <a
          href="/#booking"
          onClick={() => setIsOpen(false)}
          className="mt-2 block rounded-lg bg-[#006080] px-5 py-3 text-center font-bold text-white transition hover:bg-[#003B5C]"
        >
          Book Your Trip Now
        </a>

      </div>
    </div>
  );
}

export default PromotionPopup;

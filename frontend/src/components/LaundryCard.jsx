
import { MapPin, Star } from 'lucide-react';

export default function LaundryCard({ shop }) {
  const services = Array.isArray(shop.servicePricing)
    ? shop.servicePricing
    : [];

  const serviceNames = services.length > 0
    ? services.map((service) => service.name)
    : (shop.services ?? []);

  return (
    <a
      href={`/shops/${shop.id}`}
      className="block rounded-3xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600"
      aria-label={`View details for ${shop.name}`}
    >
      <div className="flex flex-col overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
        <div className="relative h-36 w-full bg-slate-200">
          {shop.image && (
            <img
              src={shop.image}
              alt={shop.name}
              className="h-full w-full object-cover"
            />
          )}

          <div className="absolute right-3 top-3 flex items-center gap-1 rounded-xl bg-white/95 px-2.5 py-1 shadow-sm backdrop-blur-sm">
            <span className="text-xs font-bold text-slate-800">
              {shop.rating == null
                ? 'New'
                : Number(shop.rating).toFixed(1)}
            </span>
            {shop.rating != null && (
              <Star className="h-3.5 w-3.5 fill-amber-400 stroke-amber-400" />
            )}
          </div>

          {typeof shop.isOpenNow === 'boolean' && (
            <div className={`absolute left-3 top-3 rounded-xl px-2.5 py-1 text-xs font-bold shadow-sm ${
              shop.isOpenNow
                ? 'bg-emerald-500 text-white'
                : 'bg-slate-800/85 text-white'
            }`}>
              {shop.isOpenNow ? 'Open Now' : 'Closed'}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 p-4">
          <h3 className="text-base font-bold leading-snug text-slate-900">
            {shop.name}
          </h3>

          <div className="flex flex-wrap gap-1.5">
            {serviceNames.map((service, index) => (
              <span
                key={`${service}-${index}`}
                className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700"
              >
                {service}
              </span>
            ))}
          </div>

          {services.length > 0 && (
            <div className="flex flex-col gap-1">
              {services.map((service) => (
                <div
                  key={service.id ?? `${service.name}-${service.unit}`}
                  className="flex justify-between gap-3 text-xs"
                >
                  <span className="text-slate-500">
                    {service.name}
                    {service.unit ? ` (${service.unit})` : ''}
                  </span>
                  <span className="font-semibold text-slate-700">
                    PHP {Number(service.price).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs font-medium text-slate-500">
            <MapPin className="h-3.5 w-3.5 text-rose-500" />
            <span>{shop.distance} km away</span>
            <span className="text-slate-300">|</span>
            <span>
              {shop.isOpenNow === true
                ? 'Currently open'
                : shop.isOpenNow === false
                  ? 'Currently closed'
                  : 'Hours unavailable'}
            </span>
          </div>
        </div>
      </div>
    </a>
  );
}

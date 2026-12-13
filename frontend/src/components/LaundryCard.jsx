import { MapPin, Star } from 'lucide-react';

export default function LaundryCard({ shop }) {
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
              {shop.rating ?? 'New'}
            </span>
            <Star className="h-3.5 w-3.5 fill-amber-400 stroke-amber-400" />
          </div>
        </div>

        <div className="flex flex-col gap-1 p-4">
          <h3 className="text-base font-bold leading-snug text-slate-900">
            {shop.name}
          </h3>
          <p className="text-xs font-medium text-slate-500">
            {shop.services.join(' | ')} |{' '}
            <span className="font-semibold text-slate-700">
              PHP {shop.price}/load
            </span>
          </p>
          <div className="mt-0.5 flex items-center gap-1 text-xs font-medium text-emerald-600">
            <MapPin className="h-3.5 w-3.5 fill-rose-500/20 text-rose-500" />
            <span>{shop.distance} km away</span>
            <span className="text-slate-300">|</span>
            <span>{shop.openUntil ? `Open until ${shop.openUntil}` : 'Hours unavailable'}</span>
          </div>
        </div>
      </div>
    </a>
  );
}

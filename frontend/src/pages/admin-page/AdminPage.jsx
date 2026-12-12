import { useCallback, useEffect, useState } from 'react';
import { adminRequest, logoutAccount } from '../../services/api.js';

const SERVICES = ['Self-Service', 'Full-Service', 'Dry Cleaning'];
const EMPTY = { name: '', price: '', services: [], isActive: true };
const FIELDS = [['name', 'Shop name'], ['address', 'Address'], ['price', 'Starting price (₱)'],
  ['openUntil', 'Open until'], ['distance', 'Distance (km)'], ['image', 'Photo link'],
  ['latitude', 'Latitude'], ['longitude', 'Longitude'], ['description', 'Description']];
const BUTTON = 'rounded-lg px-3 py-2 text-sm font-semibold';
const PRIMARY = `${BUTTON} bg-sky-700 text-white`;
const SOFT = `${BUTTON} bg-sky-50 text-sky-700`;
const DANGER = `${BUTTON} bg-red-50 text-red-700`;
const INPUT = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-gray-900';
const CARD = 'rounded-2xl bg-white p-3 shadow';

export default function AdminPage() {
  const [tab, setTab] = useState('Shops');
  const [data, setData] = useState({ shops: [], reviews: [] });
  const [form, setForm] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => Promise.all([adminRequest('/shops'), adminRequest('/reviews')])
    .then(([s, r]) => setData({ shops: s.shops, reviews: r.reviews }))
    .catch((e) => setError(e.message)), []);

  useEffect(() => { load(); }, [load]);

  async function run(path, method, body) {
    setError('');
    try {
      await adminRequest(path, method, body);
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  async function save(event) {
    event.preventDefault();
    const ok = await run(form.id ? `/shops/${form.id}` : '/shops', form.id ? 'PUT' : 'POST', form);
    if (ok) setForm(null);
  }

  const alert = error && <p role="alert" className="text-sm text-red-700">{error} <a className="underline" href="/login">Sign in</a></p>;

  if (form) {
    return (
      <form onSubmit={save} className="flex h-full flex-col gap-3 overflow-y-auto bg-slate-50 p-5 text-gray-900">
        <h1 className="text-xl font-bold">{form.id ? 'Edit shop' : 'Add shop'}</h1>
        {alert}
        {FIELDS.map(([key, label]) => (
          <label key={key} className="text-sm font-medium text-gray-600">
            {label}
            <input className={INPUT} value={form[key] ?? ''} required={key === 'name' || key === 'price'}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
          </label>
        ))}
        <div className="flex flex-wrap gap-2">
          {SERVICES.map((service) => {
            const on = form.services.includes(service);
            const services = on ? form.services.filter((s) => s !== service) : [...form.services, service];
            return <button type="button" key={service} aria-pressed={on} className={on ? PRIMARY : SOFT}
              onClick={() => setForm({ ...form, services })}>{service}</button>;
          })}
        </div>
        <div className="flex gap-2">
          <button type="button" className={`${SOFT} flex-1`} onClick={() => setForm(null)}>Cancel</button>
          <button className={`${PRIMARY} flex-1`}>Save shop</button>
        </div>
      </form>
    );
  }

  const shops = data.shops.filter((s) => s.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="flex h-full flex-col bg-slate-50 text-gray-900">
      <main className="flex-1 space-y-3 overflow-y-auto p-5">
        <h1 className="text-xl font-bold">{tab}</h1>
        {alert}
        {tab === 'Shops' && (
          <>
            <input className={INPUT} aria-label="Search shops" placeholder="Search shops" value={query}
              onChange={(e) => setQuery(e.target.value)} />
            <button className={`${PRIMARY} w-full`} onClick={() => setForm(EMPTY)}>Add shop</button>
            {shops.map((s) => (
              <article key={s.id} className={CARD}>
                <div className="flex gap-3">
                  {s.image && <img src={s.image} alt="" className="h-16 w-16 rounded-xl object-cover" />}
                  <div>
                    <h2 className="font-semibold">{s.name}</h2>
                    <p className="text-sm text-gray-500">★ {s.rating}, from ₱{s.price}</p>
                    <p className="text-xs text-gray-500">{s.isActive ? 'Published' : 'Hidden'}</p>
                  </div>
                </div>
                <div className="mt-2 flex justify-end gap-2">
                  <button className={SOFT} onClick={() => setForm(s)}>Edit</button>
                  <button className={SOFT} onClick={() => run(`/shops/${s.id}/visibility`, 'PATCH', { isActive: !s.isActive })}>
                    {s.isActive ? 'Hide' : 'Show'}
                  </button>
                  <button className={DANGER} onClick={() => window.confirm(`Delete ${s.name}? This can’t be undone.`) && run(`/shops/${s.id}`, 'DELETE')}>Delete</button>
                </div>
              </article>
            ))}
          </>
        )}
        {tab === 'Reviews' && !data.reviews.length && <p className="text-sm text-gray-500">No reviews yet.</p>}
        {tab === 'Reviews' && data.reviews.map((r) => (
          <article key={r.id} className={CARD}>
            <h2 className="font-semibold">{r.authorName} on {r.shopName}</h2>
            <p className="text-sm text-amber-500">{'★'.repeat(r.rating)}</p>
            <p className="text-sm text-gray-600">{r.comment}</p>
            <div className="mt-2 flex justify-end gap-2">
              <button className={SOFT} onClick={() => run(`/reviews/${r.id}`, 'PATCH', { status: r.status === 'published' ? 'pending' : 'published' })}>
                {r.status === 'published' ? 'Unpublish' : 'Approve'}
              </button>
              <button className={DANGER} onClick={() => window.confirm('Remove this review?') && run(`/reviews/${r.id}`, 'DELETE')}>Remove</button>
            </div>
          </article>
        ))}
      </main>
      <nav className="flex gap-2 border-t border-gray-200 bg-white p-3">
        {['Shops', 'Reviews'].map((name) => (
          <button key={name} className={`${tab === name ? SOFT : BUTTON} flex-1`} onClick={() => setTab(name)}>{name}</button>
        ))}
        <button className={BUTTON} onClick={() => logoutAccount().then(() => window.location.replace('/login')).catch((e) => setError(e.message))}>Log out</button>
      </nav>
    </div>
  );
}

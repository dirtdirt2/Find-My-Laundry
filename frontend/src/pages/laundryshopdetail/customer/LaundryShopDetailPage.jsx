import { useEffect, useState } from 'react';
import { ArrowLeft, Clock3, MapPin, Phone, Star, Pencil, Trash2 } from 'lucide-react';
import {
  createShopReview,
  deleteMyShopReview,
  getLaundryShop,
  getMyShopReview,
  updateMyShopReview,
} from '../../../services/api.js';

export default function LaundryShopDetailPage({ shopId }) {
  const [shop, setShop] = useState(null);
  const [myReview, setMyReview] = useState(null);
  const [reviewLoaded, setReviewLoaded] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [isEditingReview, setIsEditingReview] = useState(false);
  const [isSavingReview, setIsSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewNotice, setReviewNotice] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isActive = true;

    getLaundryShop(shopId)
      .then((response) => {
        if (!response.shop) {
          throw new Error('The backend returned invalid laundry shop details.');
        }
        if (isActive) setShop(response.shop);
      })
      .catch((requestError) => {
        if (isActive) setError(requestError.message);
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });

    getMyShopReview(shopId)
      .then((response) => {
        if (isActive) {
          setMyReview(response.review);
          setAuthRequired(false);
        }
      })
      .catch((requestError) => {
        if (!isActive) return;
        if (requestError.status === 401) {
          setAuthRequired(true);
        } else if (requestError.status !== 404) {
          setReviewError(requestError.message);
        }
      })
      .finally(() => {
        if (isActive) setReviewLoaded(true);
      });

    return () => {
      isActive = false;
    };
  }, [shopId]);

  const refreshShop = async () => {
    const response = await getLaundryShop(shopId);
    if (!response.shop) {
      throw new Error('The backend returned invalid laundry shop details.');
    }
    setShop(response.shop);
  };

  const beginEditingReview = () => {
    setReviewRating(myReview.rating);
    setReviewComment(myReview.comment);
    setReviewError('');
    setReviewNotice('');
    setIsEditingReview(true);
  };

  const cancelEditingReview = () => {
    setReviewRating(myReview?.rating ?? 0);
    setReviewComment(myReview?.comment ?? '');
    setReviewError('');
    setIsEditingReview(false);
  };

  const submitReview = async (event) => {
    event.preventDefault();
    setReviewError('');
    setReviewNotice('');
    setIsSavingReview(true);

    try {
      const review = { rating: reviewRating, comment: reviewComment };
      const response = myReview
        ? await updateMyShopReview(shopId, review)
        : await createShopReview(shopId, review);

      setMyReview(response.review);
      setReviewRating(response.review.rating);
      setReviewComment(response.review.comment);
      setIsEditingReview(false);
      setReviewNotice(
        myReview
          ? 'Your review was updated and is awaiting admin approval.'
          : 'Your review was submitted and is awaiting admin approval.'
      );

      try {
        await refreshShop();
      } catch (refreshError) {
        setReviewNotice(`Your review was saved, but the latest reviews could not be refreshed: ${refreshError.message}`);
      }
    } catch (requestError) {
      if (requestError.status === 401) {
        setAuthRequired(true);
      }
      setReviewError(requestError.message);
    } finally {
      setIsSavingReview(false);
    }
  };

  const deleteReview = async () => {
    setReviewError('');
    setReviewNotice('');
    setIsSavingReview(true);

    try {
      await deleteMyShopReview(shopId);
      setMyReview(null);
      setReviewRating(0);
      setReviewComment('');
      setIsEditingReview(false);
      setReviewNotice('Your review was deleted.');
      try {
        await refreshShop();
      } catch (refreshError) {
        setReviewNotice(`Your review was deleted, but the latest reviews could not be refreshed: ${refreshError.message}`);
      }
    } catch (requestError) {
      if (requestError.status === 401) {
        setAuthRequired(true);
      }
      setReviewError(requestError.message);
    } finally {
      setIsSavingReview(false);
    }
  };

  return (
    <main className="flex h-full flex-col bg-slate-50 font-sans text-slate-800">
      <header className="flex items-center gap-3 border-b border-slate-100 bg-white p-4">
        <a
          href="/"
          aria-label="Back to laundry shops"
          className="rounded-full p-2 text-slate-700 hover:bg-slate-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </a>
        <h1 className="font-semibold text-slate-900">Laundry shop details</h1>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {isLoading ? (
          <p className="py-8 text-center text-sm text-slate-500" role="status">
            Loading shop details...
          </p>
        ) : error ? (
          <div className="rounded-2xl bg-white p-5 text-center" role="alert">
            <p className="text-sm text-red-700">{error}</p>
            <a href="/" className="mt-4 inline-block text-sm font-semibold text-sky-700">
              Return to laundry shops
            </a>
          </div>
        ) : shop ? (
          <>
            <section className="overflow-hidden rounded-3xl bg-white shadow-sm">
              {shop.image && (
                <img
                  src={shop.image}
                  alt={shop.name}
                  className="h-48 w-full object-cover"
                />
              )}
              <div className="space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-bold text-slate-900">{shop.name}</h2>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-sm font-semibold text-slate-800">
                      {shop.rating == null ? 'New' : Number(shop.rating).toFixed(1)}
                      {shop.rating != null && (
                        <Star className="h-4 w-4 fill-amber-400 stroke-amber-400" />
                      )}
                    </span>

                    {typeof shop.isOpenNow === 'boolean' && (
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        shop.isOpenNow
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}>
                        {shop.isOpenNow ? 'Open Now' : 'Closed'}
                      </span>
                    )}
                  </div>
                </div>
                <p className="flex items-center gap-2 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 shrink-0 text-rose-500" />
                  {shop.address || 'Address unavailable'}
                </p>
                {shop.phone && (
                  <a
                    href={`tel:${shop.phone}`}
                    className="flex items-center gap-2 text-sm font-medium text-sky-700"
                  >
                    <Phone className="h-4 w-4" />
                    {shop.phone}
                  </a>
                )}
                {shop.description && (
                  <p className="text-sm leading-relaxed text-slate-600">
                    {shop.description}
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="mb-3 font-bold text-slate-900">Services and pricing</h2>
              {shop.servicePricing.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {shop.servicePricing.map((service) => (
                    <li key={service.id} className="flex justify-between gap-4 py-3 text-sm">
                      <span>
                        {service.name}
                        {service.unit && <span className="text-slate-500"> / {service.unit}</span>}
                      </span>
                      <span className="shrink-0 font-semibold">
                        PHP {service.price.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No service pricing available.</p>
              )}
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
                <Clock3 className="h-4 w-4 text-sky-600" />
                Operating hours
              </h2>
              {shop.operatingHours.length > 0 ? (
                <ul className="space-y-2 text-sm">
                  {shop.operatingHours.map((hours) => (
                    <li key={hours.dayOfWeek} className="flex justify-between gap-4">
                      <span>{hours.day}</span>
                      <span className="text-right text-slate-600">
                        {hours.isClosed ? 'Closed' : `${hours.opensAt} - ${hours.closesAt}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">Operating hours unavailable.</p>
              )}
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900">Customer reviews</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {shop.reviewSummary.averageRating === null
                      ? 'No ratings yet'
                      : `${shop.reviewSummary.averageRating} out of 5`}
                    {' · '}
                    {shop.reviewSummary.reviewCount} reviews
                  </p>
                </div>
              </div>
              {myReview && !isEditingReview && (
                <div className="mb-4 flex flex-wrap gap-2">
                  <div className="w-full rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                    <span className="font-semibold">
                      {myReview.status === 'published' ? 'Published' : 'Pending approval'}
                    </span>
                    <p className="mt-1">
                      {myReview.status === 'published'
                        ? 'Your review is visible to other customers.'
                        : 'Your review is only visible to you until an admin approves it.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={beginEditingReview}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit your review
                  </button>
                  <button
                    type="button"
                    onClick={deleteReview}
                    disabled={isSavingReview}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-100 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              )}
              {reviewLoaded && authRequired && (
                <p className="mb-4 text-sm text-slate-600">
                  <a className="font-semibold text-sky-700 hover:underline" href="/login">
                    Log in
                  </a>
                  {' '}to leave a review.
                </p>
              )}
              {reviewLoaded && !authRequired && !reviewError && (
                <form onSubmit={submitReview} className="mb-5 space-y-3 rounded-2xl bg-slate-50 p-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {myReview ? 'Your review' : 'Share your experience'}
                  </h3>
                  <div>
                    <span className="mb-1 block text-xs font-medium text-slate-600">Rating</span>
                    <div className="flex gap-1" role="group" aria-label="Choose a rating">
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <button
                          key={rating}
                          type="button"
                          aria-label={`${rating} star${rating === 1 ? '' : 's'}`}
                          aria-pressed={reviewRating === rating}
                          onClick={() => setReviewRating(rating)}
                          className="rounded p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600"
                        >
                          <Star
                            className={`h-6 w-6 ${
                              rating <= reviewRating
                                ? 'fill-amber-400 stroke-amber-400'
                                : 'stroke-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="block text-xs font-medium text-slate-600" htmlFor="shop-review-comment">
                    Comment
                    <textarea
                      id="shop-review-comment"
                      value={reviewComment}
                      onChange={(event) => setReviewComment(event.target.value)}
                      maxLength={2000}
                      rows={3}
                      required
                      placeholder="How was your experience?"
                      className="mt-1 block w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={isSavingReview || reviewRating === 0 || !reviewComment.trim()}
                      className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isSavingReview ? 'Saving...' : myReview ? 'Save changes' : 'Submit review'}
                    </button>
                    {isEditingReview && (
                      <button
                        type="button"
                        onClick={cancelEditingReview}
                        disabled={isSavingReview}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              )}
              {reviewError && (
                <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">
                  {reviewError}
                </p>
              )}
              {reviewNotice && (
                <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700" role="status">
                  {reviewNotice}
                </p>
              )}
              {shop.reviews.length > 0 ? (
                <ul className="space-y-4">
                  {shop.reviews.map((review) => (
                    <li key={review.id} className="border-t border-slate-100 pt-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold">{review.reviewerName}</span>
                        <span
                          className="flex items-center gap-0.5"
                          role="img"
                          aria-label={`${review.rating} out of 5 stars`}
                        >
                          {Array.from({ length: 5 }, (_, index) => (
                            <Star
                              key={index}
                              className={`h-3.5 w-3.5 ${
                                index < review.rating
                                  ? 'fill-amber-400 stroke-amber-400'
                                  : 'stroke-slate-300'
                              }`}
                            />
                          ))}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{review.comment}</p>
                      <time className="mt-1 block text-xs text-slate-400">
                        {new Date(review.createdAt).toLocaleDateString()}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No reviews yet.</p>
              )}
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}

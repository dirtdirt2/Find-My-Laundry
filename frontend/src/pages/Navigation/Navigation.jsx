import {
    MapContainer,
    TileLayer,
    Marker,
    CircleMarker,
    Circle,
} from "react-leaflet";
import { ChevronLeft, Search, X, MapPin } from "lucide-react";
import { useState, useEffect } from "react";
import "leaflet/dist/leaflet.css";
import "./Navigation.css";
import MapControls from "./MapControls";
import { createLaundryIcon } from "./navigationFunctions";
import { discoverLaundryShops } from "../../services/api";

function parseCoordinate(value, min, max) {
    if (value == null || String(value).trim() === "") {
        return null;
    }

    const number = Number(value);

    if (!Number.isFinite(number) || number < min || number > max) {
        return null;
    }

    return number;
}

function parseOptionalNumber(value) {
    if (value == null || String(value).trim() === "") {
        return null;
    }

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function Navigation() {
    const [selectedShop, setSelectedShop] = useState(null);
    const [shops, setShops] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [locationStatus, setLocationStatus] = useState("locating");
    const [locationError, setLocationError] = useState("");
    const [userLocation, setUserLocation] = useState(null);
    const [retryAttempt, setRetryAttempt] = useState(0);

    const describeGeolocationError = (locationError) => {
        if (locationError.code === 1) {
            return "Location permission was denied. Allow location access in your browser settings.";
        }
        if (locationError.code === 2) {
            return "Your current location is unavailable.";
        }
        if (locationError.code === 3) {
            return "Finding your location timed out. Please try again.";
        }
        return "Unable to get your current location.";
    };


    useEffect(() => {
        if (!navigator.geolocation) {
            setLocationStatus("error");
            setLocationError("Geolocation is not supported by this browser.");
            setLoading(false);
            return;
        }

        setLocationStatus("locating");
        setLocationError("");

        navigator.geolocation.getCurrentPosition(
            (position) => {
                setUserLocation({
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                });
                setLocationStatus("ready");
                setLocationError("");
                setLoading(true);
            },
            (locationError) => {
                console.warn("Unable to get user location:", {
                    code: locationError.code,
                    message: locationError.message,
                });

                setLocationStatus("error");
                setLocationError(describeGeolocationError(locationError));
                setLoading(false);
            },
            {
                enableHighAccuracy: false,
                timeout: 30000,
                maximumAge: 300000,
            }
        );
    }, [retryAttempt]);

    useEffect(() => {
        let isMounted = true;

        if (!userLocation) return () => { isMounted = false; };

        const fetchShops = async () => {
            try {
                const data = await discoverLaundryShops(
                    userLocation.latitude,
                    userLocation.longitude
                );

                console.log("[Navigation] User location:", userLocation);
                console.log("[Navigation] Discovered shops:", data.shops);
                if (!Array.isArray(data?.shops)) {
                    throw new Error("The shops API returned an invalid response.");
                }

                if (isMounted) {
                    setShops(data.shops.map((shop) => ({
                        ...shop,
                        latitude: parseCoordinate(shop.latitude, -90, 90),
                        longitude: parseCoordinate(shop.longitude, -180, 180),
                        services: Array.isArray(shop.services) ? shop.services : [],
                        rating: parseOptionalNumber(shop.rating),
                        price: parseOptionalNumber(shop.price),
                        distance: parseOptionalNumber(shop.distance),
                        openUntil: shop.openUntil || shop.opening_hours || null,
                    })));
                }
            } catch (fetchError) {
                if (isMounted) {
                    setError(fetchError.message);
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        fetchShops();

        return () => {
            isMounted = false;
        };
    }, [userLocation]);

    const searchTerm = search.trim().toLocaleLowerCase();
    const filteredShops = shops.filter((shop) => {
        if (!searchTerm) return true;

        return [
            shop.name,
            shop.address,
            ...shop.services,
        ].some((value) => String(value ?? "").toLocaleLowerCase().includes(searchTerm));
    });

    const mappedShops = filteredShops.filter((shop) =>
        Number.isFinite(shop.latitude) && Number.isFinite(shop.longitude)
    );
    const visibleSelectedShop = filteredShops.find(
        (shop) => shop.id === selectedShop?.id
    );

    return (
        <div className="navigationPage">
            {userLocation ? (
                <MapContainer
                    key={`${userLocation.latitude},${userLocation.longitude}`}
                    center={[userLocation.latitude, userLocation.longitude]}
                    zoom={15}
                    zoomControl={false}
                    style={{ height: "100%", width: "100%" }}
                >
                    <TileLayer
                        attribution='&copy; OpenStreetMap contributors'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />

                    {/* Current user location accuracy circle */}
                    <Circle
                        center={[userLocation.latitude, userLocation.longitude]}
                        radius={50}
                        pathOptions={{
                            color: "#4285F4",
                            fillColor: "#4285F4",
                            fillOpacity: 0.15,
                            weight: 1,
                        }}
                    />

                    {/* Current user location blue dot */}
                    <CircleMarker
                        center={[userLocation.latitude, userLocation.longitude]}
                        radius={9}
                        pathOptions={{
                            color: "#FFFFFF",
                            weight: 3,
                            fillColor: "#4285F4",
                            fillOpacity: 1,
                        }}
                    />

                    {mappedShops.map((shop) => (
                        <Marker
                            key={shop.id}
                            position={[shop.latitude, shop.longitude]}
                            icon={createLaundryIcon(shop.price)}
                            eventHandlers={{
                                click: () => setSelectedShop(shop),
                            }}
                        />
                    ))}

                    <MapControls
                        onLocationChange={(latitude, longitude) => {
                            setUserLocation({ latitude, longitude });
                            setLocationStatus("ready");
                            setLocationError("");
                            setLoading(true);
                        }}
                    />
                </MapContainer>
            ) : (

                <div className="navigationLocationPlaceholder" aria-live="polite">
                    {locationStatus === "locating" ? (
                        <p>Finding your current location...</p>
                    ) : (
                        <div className="locationErrorCard">
                            <div className="locationErrorIcon">
                                <MapPin size={24} strokeWidth={1.8} />
                            </div>

                            <h2>Location access needed</h2>

                            <p>
                                {locationError || "Allow location access to discover nearby laundry shops."}
                            </p>

                            <button
                                type="button"
                                className="locationRetryButton"
                                onClick={() => setRetryAttempt((attempt) => attempt + 1)}
                            >
                                <MapPin size={16} />
                                Try Again
                            </button>
                        </div>
                    )}
                </div>

            )}

            {(loading || error || locationError || (!loading && !error && searchTerm && filteredShops.length === 0)) && (
                <p className={`navigationNotice${error ? " navigationNoticeError" : ""}`}
                    role={error || locationError ? "alert" : "status"}>
                    {locationError || error || (loading
                        ? "Loading laundry shops..."
                        : "No laundry shops match your search.")}
                </p>
            )}

            {visibleSelectedShop && (
                <div className="shopPanel">
                    <div className="shopPanelHandle"></div>

                    <button
                        className="closePanelButton"
                        type="button"
                        aria-label="Close shop information"
                        onClick={() => setSelectedShop(null)}
                    >
                        <X size={18} strokeWidth={2} />
                    </button>

                    <span className="shopLabel">SELECTED SHOP</span>

                    <div className="shopHeader">
                        <div className="shopIcon"></div>

                        <div className="shopInfo">
                            <h2>{visibleSelectedShop.name}</h2>

                            <p className="shopMeta">
                                <span>★ {visibleSelectedShop.rating ?? "Rating unavailable"}</span>
                                {" · "}
                                {visibleSelectedShop.distance == null
                                    ? "Distance unavailable"
                                    : `${visibleSelectedShop.distance} km away`}
                                {" · "}
                                {visibleSelectedShop.openUntil
                                    ? `Opening hours: ${visibleSelectedShop.openUntil}`
                                    : "Opening hours unavailable"}
                            </p>

                            <p className="shopServices">
                                {visibleSelectedShop.services.length > 0
                                    ? visibleSelectedShop.services.join(" • ")
                                    : "Services unavailable"}
                            </p>
                        </div>

                        <span className="shopStatus">
                            {visibleSelectedShop.openUntil
                                ? `Hours: ${visibleSelectedShop.openUntil}`
                                : "Hours unavailable"}
                        </span>
                    </div>

                    <div className="shopPrice">
                        <span>PRICE:</span>

                        <div className="priceGroup">
                            <strong className="priceAmount">
                                {visibleSelectedShop.price == null
                                    ? "Price unavailable"
                                    : `₱${visibleSelectedShop.price}`}
                            </strong>

                            <span className="priceUnit">/kg</span>
                        </div>
                    </div>

                    <div className="serviceTags">
                        {visibleSelectedShop.services.length > 0
                            ? visibleSelectedShop.services.map((service) => (
                                <span key={service}>{service}</span>
                            ))
                            : <span>General laundry</span>}
                    </div>

                    <button
                        className="shopDetailsButton"
                        type="button"
                        disabled
                        title="Shop details will be available soon"
                    >
                        Shop details
                    </button>
                </div>
            )}

            <div className="topControls">
                <button
                    className="backButton"
                    type="button"
                    aria-label="Back to home"
                    onClick={() => {
                        window.location.href = "/";
                    }}
                >
                    <ChevronLeft size={22} strokeWidth={2} />
                </button>

                <div className="searchBar">
                    <Search size={20} color="#808080" />

                    <input
                        type="text"
                        placeholder="Search laundry shops..."
                        aria-label="Search laundry shops"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                    />
                </div>
            </div>
        </div>
    );
}

export default Navigation;

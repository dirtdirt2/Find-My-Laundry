import { MapContainer, TileLayer, Marker } from "react-leaflet";
import { ChevronLeft, Search, X } from "lucide-react";
import { useState, useEffect } from "react";
import "leaflet/dist/leaflet.css";
import "./Navigation.css";
import MapControls from "./MapControls";
import { createLaundryIcon } from "./navigationFunctions";
import { getLaundryShops } from "../../services/api";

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

function Navigation() {
    const [selectedShop, setSelectedShop] = useState(null);
    const [shops, setShops] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let isMounted = true;

        const fetchShops = async () => {
            try {
                const data = await getLaundryShops();
                if (!Array.isArray(data?.shops)) {
                    throw new Error("The shops API returned an invalid response.");
                }

                if (isMounted) {
                    setShops(data.shops.map((shop) => ({
                        ...shop,
                        latitude: parseCoordinate(shop.latitude, -90, 90),
                        longitude: parseCoordinate(shop.longitude, -180, 180),
                        services: Array.isArray(shop.services) ? shop.services : [],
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
    }, []);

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
            <MapContainer
                center={[13.6218, 123.1948]}
                zoom={15}
                zoomControl={false}
                style={{ height: "100%", width: "100%" }}
            >
                <TileLayer
                    attribution='&copy; OpenStreetMap contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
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

                <MapControls />
            </MapContainer>

            {(loading || error || (!loading && !error && searchTerm && filteredShops.length === 0)) && (
                <p className={`navigationNotice${error ? " navigationNoticeError" : ""}`}
                    role={error ? "alert" : "status"}>
                    {error || (loading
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
                                <span>★ {visibleSelectedShop.rating}</span>
                                {" · "}
                                {visibleSelectedShop.distance} km away
                                {" · "}
                                Open until {visibleSelectedShop.openUntil}
                            </p>

                            <p className="shopServices">
                                {visibleSelectedShop.services.join(" • ")}
                            </p>
                        </div>

                        <span className="shopStatus">
                            <span className="statusDot"></span>
                            {visibleSelectedShop.openUntil}
                        </span>
                    </div>

                    <div className="shopPrice">
                        <span>PRICE:</span>

                        <div className="priceGroup">
                            <strong className="priceAmount">
                                ₱{visibleSelectedShop.price}
                            </strong>

                            <span className="priceUnit">/kg</span>
                        </div>
                    </div>

                    <div className="serviceTags">
                        {visibleSelectedShop.services.map((service) => (
                            <span key={service}>{service}</span>
                        ))}
                    </div>

                    <button className="shopDetailsButton">
                        Shop details
                    </button>
                </div>
            )}

            <div className="topControls">
                <button className="backButton" type="button" aria-label="Back">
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
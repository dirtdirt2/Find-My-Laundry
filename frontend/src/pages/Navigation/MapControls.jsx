import { useMap } from "react-leaflet";
import { useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";

function MapControls({ onLocationChange }) {
    const map = useMap();
    const [locationError, setLocationError] = useState("");
    const [locating, setLocating] = useState(false);

    const describeGeolocationError = (error) => {
        if (error.code === 1) {
            return "Location permission was denied. Allow location access in your browser settings.";
        }
        if (error.code === 2) {
            return "Your current location is unavailable.";
        }
        if (error.code === 3) {
            return "Finding your location timed out. Please try again.";
        }
        return "Unable to get your current location.";
    };

    const handleCurrentLocation = () => {
        setLocationError("");
        if (!navigator.geolocation) {
            setLocationError("Geolocation is not supported by this browser.");
            return;
        }

        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                console.log("Latitude:", latitude);
                console.log("Longitude:", longitude);
                console.log("Accuracy:", position.coords.accuracy, "meters");
                map.flyTo([latitude, longitude], 16);
                onLocationChange?.(latitude, longitude);
                setLocating(false);
            },
            (error) => {
                setLocationError(describeGeolocationError(error));
                setLocating(false);
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
    };

    return (
        <div className="mapControls">
            {locationError && (
                <p className="mapControlMessage" role="alert">
                    {locationError}
                </p>
            )}

            <button
                className="mapControlButton"
                type="button"
                aria-label="Show my current location"
                disabled={locating}
                onClick={(e) => {
                    e.stopPropagation();
                    handleCurrentLocation();
                }}
            >
                <svg width="26" height="26" viewBox="0 0 26 26">
                    <circle
                        cx="13"
                        cy="13"
                        r="12"
                        fill="none"
                        stroke="#000000"
                        strokeWidth="1"
                    />
                    <circle
                        cx="13"
                        cy="13"
                        r="10"
                        fill="#40C2FF"
                        stroke="#000000"
                        strokeWidth="1"
                    />
                </svg>
            </button>

            <button
                className="mapControlButton"
                type="button"
                aria-label="Zoom in"
                onClick={(event) => {
                    event.stopPropagation();
                    map.zoomIn();
                }}
            >
                <ZoomIn size={35} strokeWidth={1.8} />
            </button>

            <button
                className="mapControlButton"
                type="button"
                aria-label="Zoom out"
                onClick={(event) => {
                    event.stopPropagation();
                    map.zoomOut();
                }}
            >
                <ZoomOut size={35} strokeWidth={1.8} />
            </button>
        </div>
    );
}

export default MapControls;
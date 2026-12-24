import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { MapPin, Navigation, Save, Search, CheckCircle2, ShieldCheck, Loader2, AlertTriangle, Info } from 'lucide-react';
import { useUpdateCompanyOfficeLocation } from '../../hooks/useQueries';

// Create a modern SVG pin divIcon for Leaflet
const createCustomMarkerIcon = () => {
  return L.divIcon({
    className: 'custom-office-pin-icon',
    html: `
      <div style="position: relative; width: 36px; height: 44px; display: flex; align-items: center; justify-content: center;">
        <svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 6px rgba(0,0,0,0.35));">
          <path d="M18 0C8.05888 0 0 8.05888 0 18C0 27.5 15.5 42.5 17.1 43.8C17.6 44.2 18.4 44.2 18.9 43.8C20.5 42.5 36 27.5 36 18C36 8.05888 27.9411 0 18 0Z" fill="#10B981"/>
          <circle cx="18" cy="18" r="7" fill="#FFFFFF"/>
        </svg>
      </div>
    `,
    iconSize: [36, 44],
    iconAnchor: [18, 44],
    popupAnchor: [0, -44],
  });
};

export default function OfficeLocationMapModal({
  isOpen,
  onClose,
  companyId,
  companyName = 'Company',
  initialLocation,
  onSaved
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);

  const updateOfficeLocationMutation = useUpdateCompanyOfficeLocation();

  // Selected coordinates & address state
  const [selectedLat, setSelectedLat] = useState(initialLocation?.latitude ?? 11.016844);
  const [selectedLng, setSelectedLng] = useState(initialLocation?.longitude ?? 76.955832);
  const [officeAddress, setOfficeAddress] = useState(initialLocation?.address || '');
  const [radiusMeters, setRadiusMeters] = useState(
    String(Number(initialLocation?.radius) > 0 ? Number(initialLocation.radius) : 5)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [locationStatus, setLocationStatus] = useState('idle'); // 'idle' | 'tracking' | 'active' | 'denied' | 'error'
  const [errorMessage, setErrorMessage] = useState('');

  // Sync state when initialLocation changes or dialog opens
  useEffect(() => {
    if (isOpen) {
      setLocationStatus('idle');
      setErrorMessage('');
      setGpsAccuracy(null);
      if (initialLocation?.latitude != null && initialLocation?.longitude != null) {
        setSelectedLat(Number(initialLocation.latitude));
        setSelectedLng(Number(initialLocation.longitude));
        setOfficeAddress(initialLocation.address || '');
      } else {
        setSelectedLat(11.016844);
        setSelectedLng(76.955832);
      }
      const initR = Number(initialLocation?.radius);
      setRadiusMeters(String(Number.isFinite(initR) && initR > 0 ? initR : 5));
    }
  }, [isOpen, initialLocation]);

  const parsedRadius = Number(radiusMeters);
  const displayRadius =
    Number.isFinite(parsedRadius) && parsedRadius >= 1 && parsedRadius <= 50000
      ? Math.round(parsedRadius * 100) / 100
      : 5;

  useEffect(() => {
    if (circleRef.current && Number.isFinite(parsedRadius) && parsedRadius >= 1 && parsedRadius <= 50000) {
      circleRef.current.setRadius(parsedRadius);
    }
  }, [parsedRadius]);

  // Center map on coordinates with animation and size invalidation
  const panToCoords = (lat, lng, zoom = 19) => {
    setSelectedLat(lat);
    setSelectedLng(lng);
    if (mapInstanceRef.current && markerRef.current && circleRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      circleRef.current.setLatLng([lat, lng]);
      mapInstanceRef.current.flyTo([lat, lng], zoom, {
        animate: true,
        duration: 0.8,
      });
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 150);
    }
  };

  // Reverse geocode to auto-fill address given coordinates
  const reverseGeocode = async (lat, lng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        { headers: { 'Accept-Language': 'en' } }
      );
      const data = await res.json();
      if (data && data.display_name) {
        setOfficeAddress(data.display_name);
      }
    } catch (err) {
      console.warn('Reverse geocode error:', err);
    }
  };

  // Initialize Leaflet map when dialog opens and container is available
  useEffect(() => {
    if (!isOpen) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
        circleRef.current = null;
      }
      return;
    }

    // Delay slightly to ensure Dialog DOM is fully mounted
    const initTimer = setTimeout(() => {
      if (!mapContainerRef.current || mapInstanceRef.current) return;

      const initLat = Number(selectedLat) || 11.016844;
      const initLng = Number(selectedLng) || 76.955832;

      const map = L.map(mapContainerRef.current, {
        center: [initLat, initLng],
        zoom: 18,
        zoomControl: true,
      });

      // OpenStreetMap tile layer (no API keys required)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      // Custom movable marker
      const pinIcon = createCustomMarkerIcon();
      const marker = L.marker([initLat, initLng], {
        draggable: true,
        icon: pinIcon,
        title: 'Office Location',
      }).addTo(map);

      const initR = Number(initialLocation?.radius);
      const configuredRadius = Number.isFinite(initR) && initR > 0 ? initR : 5;
      // Attendance geofence visual circle
      const circle = L.circle([initLat, initLng], {
        radius: configuredRadius,
        color: '#10B981',
        fillColor: '#10B981',
        fillOpacity: 0.22,
        weight: 2,
        dashArray: '4, 4',
      }).addTo(map);

      markerRef.current = marker;
      circleRef.current = circle;
      mapInstanceRef.current = map;

      // Handle marker drag
      marker.on('dragend', () => {
        const position = marker.getLatLng();
        setSelectedLat(position.lat);
        setSelectedLng(position.lng);
        circle.setLatLng(position);
        reverseGeocode(position.lat, position.lng);
      });

      // Handle map click to place/move marker
      map.on('click', (e) => {
        const { lat, lng } = e.latlng;
        marker.setLatLng([lat, lng]);
        circle.setLatLng([lat, lng]);
        setSelectedLat(lat);
        setSelectedLng(lng);
        reverseGeocode(lat, lng);
      });

      // Invalidate size to guarantee full tile rendering inside modal
      setTimeout(() => {
        map.invalidateSize();
      }, 200);
    }, 120);

    return () => {
      clearTimeout(initTimer);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
        circleRef.current = null;
      }
    };
  }, [isOpen]);

  // Track live GPS / device location
  const handleTrackCurrentLocation = () => {
    // 1. Check secure context (HTTPS or localhost)
    if (typeof window !== 'undefined' && window.isSecureContext === false && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      setLocationStatus('error');
      setErrorMessage('Geolocation requires a secure connection (HTTPS or localhost). Please click directly on the map or type your address.');
      toast.error('Geolocation requires HTTPS or localhost.');
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationStatus('error');
      setErrorMessage('Geolocation is not supported by your browser. Please search address or click on the map.');
      toast.error('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    setLocationStatus('tracking');
    setErrorMessage('');
    const loadingToast = toast.loading('Tracking your current physical location...');

    const onPositionSuccess = async (position) => {
      setIsLocating(false);
      toast.dismiss(loadingToast);
      const { latitude, longitude, accuracy } = position.coords;
      const accRounded = Math.round(accuracy);
      setGpsAccuracy(accRounded);
      setLocationStatus('active');
      setErrorMessage('');

      panToCoords(latitude, longitude, 19);

      toast.success(
        `Current location tracked! Accuracy: ±${accRounded}m`
      );

      reverseGeocode(latitude, longitude);
    };

    const onPositionError = (error) => {
      console.warn('[Geolocation error]:', error.code, error.message);
      setIsLocating(false);
      toast.dismiss(loadingToast);

      if (error.code === 1) { // PERMISSION_DENIED
        setLocationStatus('denied');
        setErrorMessage(
          'Location is turned OFF or blocked. To turn ON location: 1) Click the lock icon 🔒 near your browser URL bar and set Location to "Allow". 2) On Windows, open Windows Settings > Privacy & security > Location and turn ON "Location services". Then click "Track My Current Location" again.'
        );
        toast.error(
          'Location is turned OFF. Please allow location in browser and Windows Settings, then click Track My Current Location.',
          { duration: 7000 }
        );
      } else if (error.code === 2) { // POSITION_UNAVAILABLE
        // Attempt low-accuracy network fallback before failing
        navigator.geolocation.getCurrentPosition(
          onPositionSuccess,
          (fallbackErr) => {
            setLocationStatus('error');
            setErrorMessage('Device GPS / location is unavailable. Please ensure location services are enabled on your device, or search your address/click on the map.');
            toast.error('Device location is unavailable. Please turn on device location services or search your address.');
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
        );
      } else if (error.code === 3) { // TIMEOUT
        navigator.geolocation.getCurrentPosition(
          onPositionSuccess,
          (fallbackErr) => {
            setLocationStatus('error');
            setErrorMessage('Location request timed out. Please check your GPS signal and retry, or search your address/click on the map.');
            toast.error('Location request timed out. Please retry or click on the map.');
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
        );
      } else {
        setLocationStatus('error');
        setErrorMessage(error.message || 'Unable to retrieve location.');
        toast.error(error.message || 'Unable to retrieve location.');
      }
    };

    navigator.geolocation.getCurrentPosition(
      onPositionSuccess,
      onPositionError,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  // Search address using OpenStreetMap Nominatim geocoding
  const handleSearchAddress = async (e) => {
    e?.preventDefault?.();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery.trim())}&limit=1`,
        { headers: { 'Accept-Language': 'en' } }
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lon = parseFloat(data[0].lon);
        panToCoords(lat, lon, 18);
        setOfficeAddress(data[0].display_name || searchQuery);
        toast.success('Location found and pinned on map!');
      } else {
        toast.info('No matching location found. Please try a different landmark or street name, or click directly on the map.');
      }
    } catch {
      toast.error('Address search failed. Please click directly on the map to place the pin.');
    } finally {
      setIsSearching(false);
    }
  };

  // Save confirmed location to MongoDB
  const handleSaveLocation = async () => {
    const compId = typeof companyId === 'string' ? companyId : (companyId?._id || companyId?.id || String(companyId || ''));
    if (!compId) {
      toast.error('Company ID not found');
      return;
    }

    const lat = Number(selectedLat);
    const lon = Number(selectedLng);

    if (isNaN(lat) || isNaN(lon)) {
      toast.error('Invalid coordinates selected');
      return;
    }

    const rawR = Number(radiusMeters);
    if (!Number.isFinite(rawR) || rawR < 1 || rawR > 50000) {
      toast.error('Please enter a valid geofence radius between 1 and 50,000 metres.');
      return;
    }
    const configuredRadius = Math.round(rawR * 100) / 100;
    try {
      await updateOfficeLocationMutation.mutateAsync({
        companyId: compId,
        latitude: lat,
        longitude: lon,
        address: officeAddress || '',
        radius: configuredRadius,
        enabled: initialLocation?.enabled !== false,
      });

      toast.success(`Office location and ${configuredRadius}-metre attendance geofence saved successfully!`);
      if (onSaved) {
        onSaved({
          latitude: lat,
          longitude: lon,
          address: officeAddress || '',
          radius: configuredRadius,
        });
      }
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to save office location');
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl w-[95vw] sm:w-full p-0 overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-secondary/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
                  Set Office Location &amp; {displayRadius}-Metre Geofence
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {companyName} — Track current location, search an address, or click/drag on the map.
                </DialogDescription>
              </div>
            </div>
            <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[11px] font-bold px-2.5 py-1 hidden sm:inline-flex">
              {displayRadius}m Radius
            </Badge>
          </div>
        </DialogHeader>

        {/* Location Status Notifications & Indications */}
        {locationStatus === 'denied' && (
          <div className="p-3 mx-3 sm:mx-4 mt-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1">
              <p className="font-bold text-xs text-amber-800 dark:text-amber-300">
                Location is Turned OFF / Access Denied
              </p>
              <p className="text-[11px] leading-relaxed opacity-95">
                To track your current location, please turn ON location:
                <br />1. Click the <strong>lock icon 🔒</strong> in your browser address bar &gt; set <strong>Location to Allow</strong>.
                <br />2. On Windows: Open <strong>Settings &gt; Privacy &amp; security &gt; Location</strong> &gt; turn <strong>ON</strong> "Location services".
                <br />Once turned ON, click <strong>"Track My Current Location"</strong> again. You can also search your street address or click directly on the map.
              </p>
            </div>
          </div>
        )}

        {locationStatus === 'error' && errorMessage && (
          <div className="p-3 mx-3 sm:mx-4 mt-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-bold text-xs">Location Notice</p>
              <p className="text-[11px] opacity-90">{errorMessage}</p>
            </div>
          </div>
        )}

        {locationStatus === 'active' && (
          <div className="p-2.5 mx-3 sm:mx-4 mt-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-[11px]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Current Physical Location Tracked (±{gpsAccuracy}m)
            </span>
            <span className="text-[10px] text-muted-foreground">Live Pin Placed</span>
          </div>
        )}

        {/* Map Controls: Search + Track My Current Location */}
        <div className="p-3 sm:p-4 bg-muted/30 border-b border-border flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          <form onSubmit={handleSearchAddress} className="flex-1 flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search office building, landmark, street, city..."
                className="pl-9 h-9 text-xs rounded-xl bg-background border-border"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={isSearching}
              className="h-9 px-3 text-xs font-semibold rounded-xl shrink-0 cursor-pointer"
            >
              {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
            </Button>
          </form>

          {/* Track My Current Location Button */}
          <Button
            type="button"
            size="sm"
            onClick={handleTrackCurrentLocation}
            disabled={isLocating}
            className="h-9 px-3.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            {isLocating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Navigation className="w-3.5 h-3.5 fill-white" />
            )}
            <span>{isLocating ? 'Tracking Location...' : 'Track My Current Location'}</span>
          </Button>
        </div>

        {/* Leaflet Interactive Map View */}
        <div className="relative w-full h-[360px] sm:h-[420px] bg-muted/60">
          <div ref={mapContainerRef} className="w-full h-full z-10" />

          {/* Floating Radius Overlay Info Card */}
          <div className="absolute top-3 right-3 z-[400] bg-background/95 backdrop-blur-md border border-border rounded-xl p-2.5 shadow-lg text-xs space-y-1 pointer-events-none max-w-[210px]">
            <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>{displayRadius}m Active Geofence</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-tight">
              Green circle shows the exact {displayRadius}-metre boundary employees must be inside to check-in/out.
            </p>
            {gpsAccuracy != null && (
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold pt-0.5">
                GPS Accuracy: ±{gpsAccuracy}m
              </p>
            )}
          </div>
        </div>

        {/* Coordinates Display, Radius & Address Confirmation */}
        <div className="p-4 sm:p-5 border-t border-border bg-card space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Selected Latitude &amp; Longitude
              </Label>
              <div className="flex items-center gap-2 p-2 rounded-xl bg-secondary/50 border border-border text-xs font-mono font-bold text-foreground">
                <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">
                  {selectedLat?.toFixed(6)}, {selectedLng?.toFixed(6)}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="office-radius-input" className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Geofence Radius (Metres)
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="office-radius-input"
                  type="number"
                  min={1}
                  max={50000}
                  step="1"
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(e.target.value)}
                  placeholder="e.g. 50"
                  className="h-9 text-xs font-semibold rounded-xl bg-background border-border"
                />
                {[5, 50, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRadiusMeters(String(preset))}
                    className={`h-9 px-2 rounded-xl text-[11px] font-semibold border transition-colors shrink-0 ${
                      displayRadius === preset
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-secondary/50 text-foreground border-border hover:border-emerald-500'
                    }`}
                  >
                    {preset}m
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Physical Office Address
              </Label>
              <Input
                value={officeAddress}
                onChange={(e) => setOfficeAddress(e.target.value)}
                placeholder="Click map or type verified street address..."
                className="h-9 text-xs rounded-xl bg-background border-border"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-between pt-2 border-t border-border">
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              Click anywhere on the map or drag the pin to adjust.
            </p>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                className="h-9 px-4 text-xs font-semibold rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSaveLocation}
                disabled={updateOfficeLocationMutation.isPending}
                className="h-9 px-4 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{updateOfficeLocationMutation.isPending ? 'Saving...' : 'Save Office Location'}</span>
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

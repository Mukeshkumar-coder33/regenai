import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import '../../../core/services/location_service.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../../attendance/data/attendance_service.dart';
import '../data/company_model.dart';

class CompanyLocationSettingsView extends StatefulWidget {
  final CompanyModel company;

  const CompanyLocationSettingsView({super.key, required this.company});

  @override
  State<CompanyLocationSettingsView> createState() =>
      _CompanyLocationSettingsViewState();
}

class _CompanyLocationSettingsViewState
    extends State<CompanyLocationSettingsView> {
  final AttendanceService _attendanceService = AttendanceService();
  final Geocoding _geocoding = Geocoding();
  final MapController _mapCtrl = MapController();
  final TextEditingController _searchCtrl = TextEditingController();
  final TextEditingController _radiusCtrl = TextEditingController(text: '5');

  bool _isLoading = true;
  bool _isSaving = false;
  bool _isLocating = false;
  bool _isSearching = false;
  bool _isSatellite = false;
  bool _hasSaved = false;

  double? _latitude;
  double? _longitude;
  String _address = '';
  double _radiusMetres = 5.0;
  bool _geolocationEnabled = true;

  @override
  void initState() {
    super.initState();
    _loadSavedLocation();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _checkDeviceLocationPrompt();
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _radiusCtrl.dispose();
    _mapCtrl.dispose();
    super.dispose();
  }

  Future<void> _checkDeviceLocationPrompt() async {
    try {
      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled && mounted) {
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Row(
              children: [
                Icon(Icons.location_off_rounded, color: CeladonColors.error),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Turn On Location',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                  ),
                ),
              ],
            ),
            content: const Text(
              'Location (GPS) is currently turned off on your phone. Please turn on Location to detect your current position and configure the office geofence accurately.',
              style: TextStyle(fontSize: 13.5, height: 1.4),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text('Not Now'),
              ),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: CeladonColors.primary,
                  foregroundColor: Colors.white,
                ),
                onPressed: () async {
                  Navigator.of(ctx).pop();
                  await Geolocator.openLocationSettings();
                },
                icon: const Icon(Icons.settings_rounded, size: 16),
                label: const Text('Turn On Location'),
              ),
            ],
          ),
        );
      }
    } catch (_) {}
  }

  Future<void> _loadSavedLocation() async {
    setState(() => _isLoading = true);
    try {
      final saved = await _attendanceService.getAttendanceLocation(
        widget.company.id,
      );
      if (!mounted) return;
      if (saved != null) {
        final hasLat = saved['latitude'] != null && saved['longitude'] != null;
        final lat = hasLat ? double.tryParse(saved['latitude'].toString()) : null;
        final lon = hasLat ? double.tryParse(saved['longitude'].toString()) : null;
        final rad = double.tryParse((saved['radius'] ?? 5).toString()) ?? 5.0;
        final isEnabled = saved['enabled'] != false;
        setState(() {
          _latitude = lat ?? widget.company.latitude;
          _longitude = lon ?? widget.company.longitude;
          _address = saved['address']?.toString() ??
              (widget.company.attendanceAddress ?? widget.company.address ?? '');
          _radiusMetres = rad > 0 ? rad : 5.0;
          _radiusCtrl.text = _radiusMetres == _radiusMetres.roundToDouble()
              ? _radiusMetres.toInt().toString()
              : _radiusMetres.toString();
          _geolocationEnabled = isEnabled;
          _isLoading = false;
        });
        return;
      }
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _latitude = widget.company.latitude;
      _longitude = widget.company.longitude;
      _address = widget.company.attendanceAddress ?? widget.company.address ?? '';
      _radiusMetres = (widget.company.radius ?? 5).toDouble();
      _radiusCtrl.text = _radiusMetres.toInt().toString();
      _geolocationEnabled = widget.company.geolocationEnabled;
      _isLoading = false;
    });
  }

  Future<void> _reverseGeocode(double lat, double lon) async {
    try {
      final placemarks = await _geocoding.placemarkFromCoordinates(lat, lon);
      if (placemarks.isNotEmpty && mounted) {
        final p = placemarks.first;
        final parts = [
          p.name,
          p.street,
          p.subLocality,
          p.locality,
          p.administrativeArea,
          p.postalCode,
        ]
            .where((e) => e != null && e.trim().isNotEmpty)
            .cast<String>()
            .toSet()
            .toList();
        if (parts.isNotEmpty) {
          setState(() => _address = parts.join(', '));
        }
      }
    } catch (_) {}
  }

  void _moveMapTo(double lat, double lon, {double zoom = 17.5}) {
    try {
      _mapCtrl.move(LatLng(lat, lon), zoom);
    } catch (_) {}
  }

  Future<void> _searchAddress() async {
    final q = _searchCtrl.text.trim();
    if (q.isEmpty) return;
    setState(() => _isSearching = true);
    try {
      final results = await _geocoding.locationFromAddress(q);
      if (results.isNotEmpty && mounted) {
        final loc = results.first;
        setState(() {
          _latitude = loc.latitude;
          _longitude = loc.longitude;
          _address = q;
          _isSearching = false;
        });
        _moveMapTo(loc.latitude, loc.longitude);
        await _reverseGeocode(loc.latitude, loc.longitude);
      } else {
        if (mounted) {
          setState(() => _isSearching = false);
          _showMsg(
            'Location not found. Tap on the map to place the marker manually.',
            isError: true,
          );
        }
      }
    } catch (_) {
      if (mounted) {
        setState(() => _isSearching = false);
        _showMsg(
          'Address lookup unavailable. Tap on the map to place the marker manually.',
          isError: true,
        );
      }
    }
  }

  Future<void> _useCurrentLocation() async {
    setState(() => _isLocating = true);
    try {
      final pos = await LocationService.getCurrentPosition();
      if (!mounted) return;
      setState(() {
        _latitude = pos.latitude;
        _longitude = pos.longitude;
        _isLocating = false;
      });
      _moveMapTo(pos.latitude, pos.longitude, zoom: 18);
      await _reverseGeocode(pos.latitude, pos.longitude);
    } on LocationCustomException catch (e) {
      if (!mounted) return;
      setState(() => _isLocating = false);
      if (e.code == 'LOCATION_DISABLED') {
        _checkDeviceLocationPrompt();
      } else {
        _showMsg(e.message, isError: true);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _isLocating = false);
      _showMsg('Could not detect current location: $e', isError: true);
    }
  }

  void _onMapTap(LatLng pos) {
    setState(() {
      _latitude = pos.latitude;
      _longitude = pos.longitude;
    });
    _reverseGeocode(pos.latitude, pos.longitude);
  }

  Future<void> _saveConfiguration() async {
    if (_latitude == null || _longitude == null) {
      _showMsg('Please tap on the map or use Current Location first.', isError: true);
      return;
    }
    final parsedRadius = double.tryParse(_radiusCtrl.text.trim());
    if (parsedRadius == null || parsedRadius <= 0 || parsedRadius > 50000) {
      _showMsg(
        'Please enter a valid positive attendance radius in metres (e.g. 5).',
        isError: true,
      );
      return;
    }

    setState(() => _isSaving = true);
    try {
      final resolvedAddress = _address.trim().isNotEmpty
          ? _address.trim()
          : '${widget.company.name} (${_latitude!.toStringAsFixed(5)}, ${_longitude!.toStringAsFixed(5)})';
      final savedLoc = await _attendanceService.updateOfficeLocation(
        widget.company.id,
        latitude: _latitude!,
        longitude: _longitude!,
        address: resolvedAddress,
        radius: parsedRadius,
        enabled: _geolocationEnabled,
      );
      if (!mounted) return;
      final serverRadius = savedLoc != null && savedLoc['radius'] != null
          ? double.tryParse(savedLoc['radius'].toString())
          : null;
      final effectiveRadius = serverRadius ?? parsedRadius;
      setState(() {
        _isSaving = false;
        _hasSaved = true;
        _radiusMetres = effectiveRadius;
        _radiusCtrl.text = effectiveRadius == effectiveRadius.roundToDouble()
            ? effectiveRadius.toInt().toString()
            : effectiveRadius.toString();
        _address = resolvedAddress;
      });
      if (serverRadius != null && (serverRadius - parsedRadius).abs() > 0.01) {
        _showMsg(
          'Location saved, but server returned ${serverRadius.toInt()}m radius (deploy latest backend to persist ${parsedRadius.toInt()}m).',
          isError: true,
        );
      } else {
        _showMsg(
          'Company location & ${effectiveRadius.toInt()}m attendance radius saved!',
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSaving = false);
      _showMsg('Failed to save location: $e', isError: true);
    }
  }

  void _showMsg(String msg, {bool isError = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? CeladonColors.error : CeladonColors.primary,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final hasCoords = _latitude != null && _longitude != null;
    final mapCenter = hasCoords
        ? LatLng(_latitude!, _longitude!)
        : const LatLng(11.0168, 76.9558);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_hasSaved);
      },
      child: Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(
        child: _isLoading
            ? const Center(
                child: CircularProgressIndicator(color: CeladonColors.primary),
              )
            : ListView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
                children: [
                  ReGenPageHeader(
                    title: 'Location',
                    subtitle:
                        'Search, pin your office on Google Maps, and set attendance radius.',
                    onBack: () => Navigator.of(context).pop(_hasSaved),
                  ),
                  const SizedBox(height: 14),

                  // Location-Based Attendance ON / OFF Control
                  Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: CeladonColors.borderLight),
                    ),
                    child: SwitchListTile(
                      value: _geolocationEnabled,
                      activeThumbColor: CeladonColors.primary,
                      title: const Text(
                        'Location-Based Attendance',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      subtitle: Text(
                        _geolocationEnabled
                            ? 'ON • Employees must be within the office geofence to check in/out or take breaks.'
                            : 'OFF • Employees can check in/out and take breaks without GPS or geofence checks.',
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: CeladonColors.textSecondary,
                        ),
                      ),
                      onChanged: _isSaving
                          ? null
                          : (val) async {
                              setState(() => _geolocationEnabled = val);
                              try {
                                await _attendanceService.updateOfficeLocation(
                                  widget.company.id,
                                  latitude: _latitude ?? widget.company.latitude,
                                  longitude: _longitude ?? widget.company.longitude,
                                  address: _address.isNotEmpty
                                      ? _address
                                      : (widget.company.attendanceAddress ?? widget.company.address),
                                  radius: _radiusMetres > 0 ? _radiusMetres : 5.0,
                                  enabled: val,
                                );
                                _hasSaved = true;
                                _showMsg(
                                  'Location-based attendance turned ${val ? 'ON' : 'OFF'}.',
                                );
                              } catch (e) {
                                if (mounted) {
                                  setState(() => _geolocationEnabled = !val);
                                  _showMsg('Failed to update setting: $e', isError: true);
                                }
                              }
                            },
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Search Bar + Use Current Location + Interactive Map
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: CeladonColors.borderLight),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _searchCtrl,
                                onSubmitted: (_) => _searchAddress(),
                                decoration: InputDecoration(
                                  hintText: 'Search address or place...',
                                  isDense: true,
                                  filled: true,
                                  fillColor: CeladonColors.background,
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            IconButton.filled(
                              onPressed: _isSearching ? null : _searchAddress,
                              style: IconButton.styleFrom(
                                backgroundColor: CeladonColors.primary,
                              ),
                              icon: _isSearching
                                  ? const SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: Colors.white,
                                      ),
                                    )
                                  : const Icon(
                                      Icons.search_rounded,
                                      color: Colors.white,
                                    ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          onPressed: _isLocating ? null : _useCurrentLocation,
                          icon: _isLocating
                              ? const SizedBox(
                                  width: 15,
                                  height: 15,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(Icons.my_location_rounded, size: 17),
                          label: Text(
                            _isLocating
                                ? 'Detecting GPS...'
                                : 'Use Current Location',
                          ),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: CeladonColors.primary,
                            side: const BorderSide(
                              color: CeladonColors.primary,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(10),
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),

                        // Interactive Google Maps View with Tap-to-Pin Marker & Live Radius Circle
                        ClipRRect(
                          borderRadius: BorderRadius.circular(14),
                          child: SizedBox(
                            height: 300,
                            child: Stack(
                              children: [
                                FlutterMap(
                                  mapController: _mapCtrl,
                                  options: MapOptions(
                                    initialCenter: mapCenter,
                                    initialZoom: hasCoords ? 17.5 : 13.0,
                                    onTap: (_, latLng) => _onMapTap(latLng),
                                  ),
                                  children: [
                                    TileLayer(
                                      urlTemplate: _isSatellite
                                          ? 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'
                                          : 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
                                      userAgentPackageName:
                                          'com.mukeshkumar_coder33.regen_mobile',
                                    ),
                                    if (hasCoords)
                                      CircleLayer(
                                        circles: [
                                          CircleMarker(
                                            point: LatLng(_latitude!, _longitude!),
                                            radius: _radiusMetres > 0
                                                ? _radiusMetres
                                                : 5.0,
                                            useRadiusInMeter: true,
                                            color: CeladonColors.primary.withValues(
                                              alpha: 0.22,
                                            ),
                                            borderColor: CeladonColors.primary,
                                            borderStrokeWidth: 2.5,
                                          ),
                                        ],
                                      ),
                                    if (hasCoords)
                                      MarkerLayer(
                                        markers: [
                                          Marker(
                                            point: LatLng(_latitude!, _longitude!),
                                            width: 44,
                                            height: 44,
                                            child: const Icon(
                                              Icons.location_on_rounded,
                                              color: CeladonColors.error,
                                              size: 40,
                                            ),
                                          ),
                                        ],
                                      ),
                                  ],
                                ),
                                Positioned(
                                  top: 8,
                                  right: 8,
                                  child: Material(
                                    color: Colors.white.withValues(alpha: 0.92),
                                    borderRadius: BorderRadius.circular(20),
                                    elevation: 2,
                                    child: InkWell(
                                      borderRadius: BorderRadius.circular(20),
                                      onTap: () => setState(
                                        () => _isSatellite = !_isSatellite,
                                      ),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 6,
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(
                                              _isSatellite
                                                  ? Icons.map_rounded
                                                  : Icons.satellite_alt_rounded,
                                              size: 14,
                                              color: CeladonColors.primary,
                                            ),
                                            const SizedBox(width: 4),
                                            Text(
                                              _isSatellite ? 'Map' : 'Satellite',
                                              style: const TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w700,
                                                color: CeladonColors.textPrimary,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'Tip: Tap anywhere on the map to pinpoint your exact office entrance.',
                          style: TextStyle(
                            fontSize: 11,
                            color: CeladonColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),

                  if (hasCoords) ...[
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: CeladonColors.borderLight),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Selected Location',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 6),
                          if (_address.isNotEmpty)
                            Text(
                              _address,
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                          const SizedBox(height: 4),
                          Text(
                            'Latitude: ${_latitude!.toStringAsFixed(6)}   •   Longitude: ${_longitude!.toStringAsFixed(6)}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: CeladonColors.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),

                    // Set Attendance Radius
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: CeladonColors.borderLight),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Set Attendance Radius',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: [5, 10, 25, 50].map((preset) {
                              final selected =
                                  _radiusMetres == preset.toDouble();
                              return ChoiceChip(
                                label: Text('$preset m'),
                                selected: selected,
                                selectedColor: CeladonColors.primary,
                                labelStyle: TextStyle(
                                  color: selected
                                      ? Colors.white
                                      : CeladonColors.textPrimary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 12,
                                ),
                                onSelected: (_) {
                                  setState(() {
                                    _radiusMetres = preset.toDouble();
                                    _radiusCtrl.text = preset.toString();
                                  });
                                },
                              );
                            }).toList(),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _radiusCtrl,
                            keyboardType: const TextInputType.numberWithOptions(
                              decimal: true,
                            ),
                            decoration: InputDecoration(
                              labelText: 'Radius (metres)',
                              hintText: '5',
                              filled: true,
                              fillColor: CeladonColors.background,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            onChanged: (v) {
                              final parsed = double.tryParse(v.trim());
                              if (parsed != null &&
                                  parsed > 0 &&
                                  parsed <= 50000) {
                                setState(() => _radiusMetres = parsed);
                              }
                            },
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),

                    ElevatedButton.icon(
                      onPressed: _isSaving ? null : _saveConfiguration,
                      icon: _isSaving
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.save_rounded, size: 18),
                      label: Text(
                        _isSaving ? 'Saving...' : 'Save Location & Radius',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: CeladonColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
      ),
      ),
    );
  }
}

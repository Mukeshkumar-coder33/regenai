/**
 * Media devices utility for WebRTC calls, team meetings, and voice messages.
 * Supports external USB cameras, microphones, speakers, and headsets with
 * dynamic enumeration, devicechange listening, independent track fallback,
 * setSinkId output routing, and comprehensive DOMException handling.
 */

const PREF_KEYS = {
  camera: 'regen_pref_camera_id',
  microphone: 'regen_pref_mic_id',
  speaker: 'regen_pref_speaker_id',
};

export function getSavedMediaDevicePreferences() {
  if (typeof window === 'undefined') {
    return { cameraId: '', microphoneId: '', speakerId: '' };
  }
  try {
    return {
      cameraId: localStorage.getItem(PREF_KEYS.camera) || '',
      microphoneId: localStorage.getItem(PREF_KEYS.microphone) || '',
      speakerId: localStorage.getItem(PREF_KEYS.speaker) || '',
    };
  } catch {
    return { cameraId: '', microphoneId: '', speakerId: '' };
  }
}

export function saveMediaDevicePreferences({ cameraId, microphoneId, speakerId } = {}) {
  if (typeof window === 'undefined') return;
  try {
    if (cameraId !== undefined) localStorage.setItem(PREF_KEYS.camera, cameraId || '');
    if (microphoneId !== undefined) localStorage.setItem(PREF_KEYS.microphone, microphoneId || '');
    if (speakerId !== undefined) localStorage.setItem(PREF_KEYS.speaker, speakerId || '');
  } catch {}
}

/**
 * Cleanly stop all tracks in a MediaStream.
 */
export function stopMediaStream(stream) {
  if (!stream) return;
  try {
    const tracks = stream.getTracks ? stream.getTracks() : [];
    tracks.forEach((track) => {
      try {
        track.stop();
      } catch {}
      try {
        if (typeof stream.removeTrack === 'function') {
          stream.removeTrack(track);
        }
      } catch {}
    });
  } catch (e) {
    console.warn('[mediaUtils] Error stopping media tracks:', e);
  }
}

export function getTrackDeviceId(track) {
  try {
    return track?.getSettings?.().deviceId || '';
  } catch {
    return '';
  }
}

export function isAudioOutputSelectionSupported() {
  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('audio');
    return typeof el.setSinkId === 'function';
  } catch {
    return false;
  }
}

/**
 * Apply audio output device (speaker / USB headset) via HTMLMediaElement.setSinkId()
 * when supported by the browser. Never throws on unsupported browsers.
 */
export async function applyAudioOutputDevice(mediaEl, deviceId) {
  if (!mediaEl || typeof mediaEl.setSinkId !== 'function') {
    return { supported: false, applied: false };
  }
  try {
    await mediaEl.setSinkId(deviceId || '');
    return { supported: true, applied: true };
  } catch (err) {
    console.warn('[mediaUtils] setSinkId failed, falling back to default output:', err?.message || err);
    if (deviceId) {
      try {
        await mediaEl.setSinkId('');
      } catch {}
    }
    return { supported: true, applied: false, error: err };
  }
}

/**
 * Parse browser getUserMedia DOMException into clear, actionable messages.
 * Handles NotFoundError, NotAllowedError, NotReadableError, OverconstrainedError,
 * AbortError, SecurityError, and insecure-context errors.
 */
export function parseMediaError(err, requestedType = 'audio') {
  const name = err?.name || '';
  const msg = String(err?.message || '').toLowerCase();

  // Insecure context / unsupported API
  if (
    name === 'SecurityError' ||
    msg.includes('secure context') ||
    msg.includes('only secure origins') ||
    !navigator?.mediaDevices ||
    !navigator?.mediaDevices?.getUserMedia
  ) {
    return {
      title: 'Microphone & Camera Blocked (Security)',
      message:
        'Browser security requires a secure HTTPS connection (or localhost) and an allowed Permissions-Policy to access your camera and microphone.',
      troubleshooting: [
        'Ensure you are accessing ReGen via HTTPS (or localhost).',
        'Verify that browser/server Permissions-Policy allows microphone and camera.',
        'Reload the page after checking the URL.',
      ],
      type: 'security_error',
    };
  }

  // NotFoundError / DevicesNotFoundError
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    msg.includes('requested device not found') ||
    msg.includes('device not found') ||
    msg.includes('not found')
  ) {
    if (requestedType === 'video') {
      return {
        title: 'Camera or Microphone Not Found',
        message:
          'No camera or microphone was detected. Connect your USB webcam or USB microphone/headset and click Retry.',
        troubleshooting: [
          'Ensure your USB webcam, microphone, or headset is firmly plugged in.',
          'Open Device Settings to select an available USB camera or microphone.',
          'Verify camera and microphone access is enabled in OS Privacy settings.',
        ],
        type: 'device_not_found',
      };
    }
    return {
      title: 'Microphone Not Found',
      message:
        'No microphone was detected on this computer. Please connect a USB microphone or headset and click Retry.',
      troubleshooting: [
        'Plug in your USB microphone, USB headset, or Bluetooth headset.',
        'Check your OS Sound Settings to confirm the recording device is enabled.',
        'Click Refresh in Device Settings once connected.',
      ],
      type: 'device_not_found',
    };
  }

  // NotAllowedError / PermissionDeniedError
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    msg.includes('permission denied') ||
    msg.includes('not allowed') ||
    msg.includes('permission dismissed')
  ) {
    return {
      title: 'Permission Denied',
      message:
        'Access to your microphone or camera was denied by the browser or system policy. Grant permission to continue.',
      troubleshooting: [
        'Click the lock/tune icon on the left side of your browser address bar.',
        'Set Microphone and Camera to "Allow".',
        'Check Windows/macOS Privacy settings if browser permission is already allowed.',
      ],
      type: 'permission_denied',
    };
  }

  // NotReadableError / TrackStartError
  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    msg.includes('could not start') ||
    msg.includes('already in use') ||
    msg.includes('in use')
  ) {
    return {
      title: 'Device Already in Use',
      message:
        'Your USB/built-in microphone or camera is currently busy or locked by another application or browser tab.',
      troubleshooting: [
        'Close other apps (Zoom, Teams, Meet, OBS) or tabs using the camera/mic.',
        'Unplug and reconnect your USB webcam or headset.',
        'Try selecting a different device in Device Settings.',
      ],
      type: 'device_busy',
    };
  }

  // OverconstrainedError
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      title: 'Unsupported Device Settings',
      message:
        'The selected camera or microphone could not satisfy the requested settings or was disconnected.',
      troubleshooting: [
        'ReGen will fall back to an available default device on retry.',
        'Check Device Settings to choose a connected USB camera or microphone.',
      ],
      type: 'overconstrained',
    };
  }

  // AbortError
  if (name === 'AbortError') {
    return {
      title: 'Device Initialization Interrupted',
      message:
        'The camera or microphone hardware did not respond in time or was disconnected while starting.',
      troubleshooting: [
        'Reconnect your USB camera or headset and wait a second.',
        'Click Retry Connection to try again.',
      ],
      type: 'aborted',
    };
  }

  return {
    title: 'Microphone / Camera Error',
    message: err?.message || 'Unable to access your audio or video device. Please check your hardware connection.',
    troubleshooting: [
      'Check that your USB or built-in microphone and camera are connected.',
      'Check browser permissions and click Retry.',
    ],
    type: 'unknown',
  };
}

/**
 * Enumerate connected cameras, microphones, and speakers/headsets.
 * Optionally requests permissions first when labels are empty.
 */
export async function enumerateMediaDevices({
  requestPermissionsIfMissing = false,
  mediaType = 'all',
} = {}) {
  const emptyResult = {
    audioInputs: [],
    audioOutputs: [],
    videoInputs: [],
    hasMicrophone: false,
    hasCamera: false,
    hasSpeaker: false,
    sinkIdSupported: isAudioOutputSelectionSupported(),
  };

  if (typeof navigator === 'undefined' || !navigator?.mediaDevices?.enumerateDevices) {
    return emptyResult;
  }

  let devices = await navigator.mediaDevices.enumerateDevices();
  const hasLabels = devices.some((d) => Boolean(d.label));

  if (requestPermissionsIfMissing && !hasLabels && navigator.mediaDevices.getUserMedia) {
    let tempStream = null;
    try {
      if (mediaType === 'audio') {
        tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } else {
        try {
          tempStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        } catch {
          try {
            tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          } catch {
            tempStream = await navigator.mediaDevices.getUserMedia({ video: true });
          }
        }
      }
    } catch {
      // Permission denied or hardware missing; proceed with available metadata
    } finally {
      if (tempStream) stopMediaStream(tempStream);
    }
    try {
      devices = await navigator.mediaDevices.enumerateDevices();
    } catch {}
  }

  const audioInputs = [];
  const audioOutputs = [];
  const videoInputs = [];

  for (const d of devices) {
    if (!d.deviceId && d.kind !== 'audiooutput') {
      // Include devices even if deviceId is blank before permission so presence is known
    }
    if (d.kind === 'audioinput') {
      audioInputs.push({
        deviceId: d.deviceId,
        groupId: d.groupId,
        label: d.label || `Microphone ${audioInputs.length + 1}`,
        kind: d.kind,
      });
    } else if (d.kind === 'audiooutput') {
      audioOutputs.push({
        deviceId: d.deviceId,
        groupId: d.groupId,
        label: d.label || `Speaker / Headset ${audioOutputs.length + 1}`,
        kind: d.kind,
      });
    } else if (d.kind === 'videoinput') {
      videoInputs.push({
        deviceId: d.deviceId,
        groupId: d.groupId,
        label: d.label || `Camera ${videoInputs.length + 1}`,
        kind: d.kind,
      });
    }
  }

  return {
    audioInputs,
    audioOutputs,
    videoInputs,
    hasMicrophone: audioInputs.length > 0,
    hasCamera: videoInputs.length > 0,
    hasSpeaker: audioOutputs.length > 0,
    sinkIdSupported: isAudioOutputSelectionSupported(),
  };
}

/**
 * Subscribe to browser hardware devicechange events (USB plug/unplug).
 * Returns an unsubscribe function.
 */
export function subscribeToDeviceChanges(callback) {
  if (typeof navigator === 'undefined' || !navigator?.mediaDevices?.addEventListener) {
    return () => {};
  }
  const handler = () => {
    if (typeof callback === 'function') callback();
  };
  navigator.mediaDevices.addEventListener('devicechange', handler);
  return () => {
    try {
      navigator.mediaDevices.removeEventListener('devicechange', handler);
    } catch {}
  };
}

function buildTrackConstraint(preferredId, availableList) {
  if (!preferredId) return true;
  if (Array.isArray(availableList) && availableList.length > 0) {
    const stillConnected = availableList.some((d) => d.deviceId === preferredId);
    if (!stillConnected) return true;
  }
  return { deviceId: { ideal: preferredId } };
}

/**
 * Acquire a single audio or video track for live mid-call device switching.
 */
export async function acquireSingleTrack({ kind = 'audio', deviceId = '' } = {}) {
  if (!navigator?.mediaDevices?.getUserMedia) {
    throw new Error('navigator.mediaDevices.getUserMedia is not supported or requires HTTPS.');
  }
  const constraint = deviceId ? { deviceId: { exact: deviceId } } : true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(
      kind === 'video' ? { video: constraint } : { audio: constraint }
    );
  } catch (err) {
    if (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError') {
      stream = await navigator.mediaDevices.getUserMedia(
        kind === 'video' ? { video: true } : { audio: true }
      );
    } else {
      throw err;
    }
  }
  const track = kind === 'video' ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
  if (!track) {
    stopMediaStream(stream);
    const notFoundErr = new Error(`No ${kind} track available from selected device.`);
    notFoundErr.name = 'NotFoundError';
    throw notFoundErr;
  }
  return { stream, track };
}

/**
 * Acquire media stream with USB-aware constraints and independent fallbacks:
 * - Voice calls: { audio } only (camera never required)
 * - Video calls: tries { audio, video }, then acquires audio & video independently
 *   so missing camera falls back to audio-only and missing mic can fall back to video-only.
 */
export async function getSafeMediaStream({
  mediaType = 'voice',
  allowAudioFallback = true,
  allowVideoOnlyFallback = false,
  onAudioFallback = null,
  onVideoOnlyFallback = null,
  audioDeviceId,
  videoDeviceId,
} = {}) {
  if (!navigator?.mediaDevices?.getUserMedia) {
    const secErr = new Error('navigator.mediaDevices.getUserMedia is not supported or requires a secure context (HTTPS/localhost).');
    secErr.name = 'SecurityError';
    throw secErr;
  }

  const prefs = getSavedMediaDevicePreferences();
  const desiredAudioId = audioDeviceId !== undefined ? audioDeviceId : prefs.microphoneId;
  const desiredVideoId = videoDeviceId !== undefined ? videoDeviceId : prefs.cameraId;

  let enumerated = { audioInputs: [], videoInputs: [] };
  try {
    enumerated = await enumerateMediaDevices({ requestPermissionsIfMissing: false });
  } catch {}

  const audioConstraint = buildTrackConstraint(desiredAudioId, enumerated.audioInputs);
  const videoConstraint = buildTrackConstraint(desiredVideoId, enumerated.videoInputs);

  const isVideo = mediaType === 'video';

  if (!isVideo) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      return { stream, fallbackToAudio: false, fallbackToVideoOnly: false };
    } catch (err) {
      if (audioConstraint !== true && (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        return { stream, fallbackToAudio: false, fallbackToVideoOnly: false };
      }
      throw err;
    }
  }

  // Video call: try combined first
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraint,
      video: videoConstraint,
    });
    return { stream, fallbackToAudio: false, fallbackToVideoOnly: false };
  } catch (combinedErr) {
    // Do not bypass explicit permission denial
    if (combinedErr?.name === 'NotAllowedError' || combinedErr?.name === 'PermissionDeniedError' || combinedErr?.name === 'SecurityError') {
      throw combinedErr;
    }

    // Acquire audio and video independently so one missing/busy USB device doesn't block the other
    let audioStream = null;
    let videoStream = null;
    let audioErr = null;
    let videoErr = null;

    try {
      audioStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
    } catch (e1) {
      if (audioConstraint !== true && (e1?.name === 'OverconstrainedError' || e1?.name === 'NotFoundError')) {
        try {
          audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (e2) {
          audioErr = e2;
        }
      } else {
        audioErr = e1;
      }
    }

    try {
      videoStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint });
    } catch (e1) {
      if (videoConstraint !== true && (e1?.name === 'OverconstrainedError' || e1?.name === 'NotFoundError')) {
        try {
          videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
        } catch (e2) {
          videoErr = e2;
        }
      } else {
        videoErr = e1;
      }
    }

    if (audioStream && videoStream) {
      const combined = new MediaStream([
        ...audioStream.getAudioTracks(),
        ...videoStream.getVideoTracks(),
      ]);
      return { stream: combined, fallbackToAudio: false, fallbackToVideoOnly: false };
    }

    if (audioStream && allowAudioFallback) {
      if (typeof onAudioFallback === 'function') {
        onAudioFallback(videoErr || combinedErr);
      }
      return { stream: audioStream, fallbackToAudio: true, fallbackToVideoOnly: false };
    }

    if (videoStream && allowVideoOnlyFallback) {
      if (typeof onVideoOnlyFallback === 'function') {
        onVideoOnlyFallback(audioErr || combinedErr);
      }
      return { stream: videoStream, fallbackToAudio: false, fallbackToVideoOnly: true };
    }

    if (audioStream) stopMediaStream(audioStream);
    if (videoStream) stopMediaStream(videoStream);
    throw audioErr || videoErr || combinedErr;
  }
}

/**
 * Check permission status for audio / video where supported by browser.
 */
export async function checkMediaPermissions() {
  const result = { microphone: 'prompt', camera: 'prompt', supported: false };
  if (typeof navigator === 'undefined' || !navigator?.permissions?.query) {
    return result;
  }
  result.supported = true;
  try {
    const micStatus = await navigator.permissions.query({ name: 'microphone' });
    result.microphone = micStatus.state;
  } catch {}
  try {
    const camStatus = await navigator.permissions.query({ name: 'camera' });
    result.camera = camStatus.state;
  } catch {}
  return result;
}

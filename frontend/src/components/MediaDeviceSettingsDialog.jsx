import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Camera, Mic, Volume2, RefreshCw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  enumerateMediaDevices,
  subscribeToDeviceChanges,
  stopMediaStream,
  applyAudioOutputDevice,
  parseMediaError,
  getSavedMediaDevicePreferences,
  saveMediaDevicePreferences,
} from '../lib/mediaUtils';

export default function MediaDeviceSettingsDialog({
  open,
  onClose,
  selectedCameraId,
  selectedMicId,
  selectedSpeakerId,
  onSelectCamera,
  onSelectMicrophone,
  onSelectSpeaker,
  isCallActive = false,
}) {
  const [devices, setDevices] = useState({
    audioInputs: [],
    audioOutputs: [],
    videoInputs: [],
    sinkIdSupported: false,
  });
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [testingSpeaker, setTestingSpeaker] = useState(false);

  const previewVideoRef = useRef(null);
  const previewStreamRef = useRef(null);
  const micStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  const stopPreviewStreams = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {}
      audioCtxRef.current = null;
    }
    stopMediaStream(previewStreamRef.current);
    previewStreamRef.current = null;
    stopMediaStream(micStreamRef.current);
    micStreamRef.current = null;
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setMicLevel(0);
  }, []);

  const refreshDeviceList = useCallback(async (requestPerm = true) => {
    setLoadingDevices(true);
    try {
      const res = await enumerateMediaDevices({
        requestPermissionsIfMissing: requestPerm,
        mediaType: 'all',
      });
      setDevices(res);

      // Reconcile saved/selected IDs if a USB device was unplugged
      const prefs = getSavedMediaDevicePreferences();
      const camId = selectedCameraId || prefs.cameraId;
      const micId = selectedMicId || prefs.microphoneId;
      const spkId = selectedSpeakerId || prefs.speakerId;

      if (camId && res.videoInputs.length > 0 && !res.videoInputs.some((d) => d.deviceId === camId)) {
        const fallbackCam = res.videoInputs[0].deviceId;
        saveMediaDevicePreferences({ cameraId: fallbackCam });
        onSelectCamera?.(fallbackCam);
      } else if (!camId && res.videoInputs.length > 0) {
        onSelectCamera?.(res.videoInputs[0].deviceId);
      }

      if (micId && res.audioInputs.length > 0 && !res.audioInputs.some((d) => d.deviceId === micId)) {
        const fallbackMic = res.audioInputs[0].deviceId;
        saveMediaDevicePreferences({ microphoneId: fallbackMic });
        onSelectMicrophone?.(fallbackMic);
      } else if (!micId && res.audioInputs.length > 0) {
        onSelectMicrophone?.(res.audioInputs[0].deviceId);
      }

      if (spkId && res.audioOutputs.length > 0 && !res.audioOutputs.some((d) => d.deviceId === spkId)) {
        const fallbackSpk = res.audioOutputs[0].deviceId;
        saveMediaDevicePreferences({ speakerId: fallbackSpk });
        onSelectSpeaker?.(fallbackSpk);
      } else if (!spkId && res.audioOutputs.length > 0) {
        onSelectSpeaker?.(res.audioOutputs[0].deviceId);
      }
    } catch (err) {
      const parsed = parseMediaError(err, 'video');
      setPreviewError(parsed.message);
    } finally {
      setLoadingDevices(false);
    }
  }, [selectedCameraId, selectedMicId, selectedSpeakerId, onSelectCamera, onSelectMicrophone, onSelectSpeaker]);

  // Start camera preview & microphone input level meter while dialog is open
  const startPreviews = useCallback(async (camId, micId) => {
    stopPreviewStreams();
    setPreviewError('');
    if (!navigator?.mediaDevices?.getUserMedia) {
      setPreviewError('Camera and microphone preview requires HTTPS or localhost.');
      return;
    }

    // 1. Camera preview (skipped if no cameras connected)
    if (devices.videoInputs.length > 0 || camId) {
      try {
        const vStream = await navigator.mediaDevices.getUserMedia({
          video: camId ? { deviceId: { ideal: camId } } : true,
        });
        previewStreamRef.current = vStream;
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = vStream;
        }
      } catch (err) {
        const parsed = parseMediaError(err, 'video');
        setPreviewError(parsed.message);
      }
    }

    // 2. Microphone level meter
    if (devices.audioInputs.length > 0 || micId) {
      try {
        const aStream = await navigator.mediaDevices.getUserMedia({
          audio: micId ? { deviceId: { ideal: micId } } : true,
        });
        micStreamRef.current = aStream;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(aStream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const updateLevel = () => {
            if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') return;
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
            const avg = sum / dataArray.length;
            setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
            rafRef.current = requestAnimationFrame(updateLevel);
          };
          updateLevel();
        }
      } catch (err) {
        if (!previewError) {
          const parsed = parseMediaError(err, 'audio');
          setPreviewError(parsed.message);
        }
      }
    }
  }, [devices.videoInputs.length, devices.audioInputs.length, stopPreviewStreams, previewError]);

  useEffect(() => {
    if (!open) {
      stopPreviewStreams();
      return;
    }
    refreshDeviceList(true);
    const unsub = subscribeToDeviceChanges(() => {
      refreshDeviceList(false);
    });
    return () => {
      unsub();
      stopPreviewStreams();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Avoid grabbing exclusive USB hardware during an active call if already in use
    if (isCallActive) return;
    startPreviews(selectedCameraId, selectedMicId);
    return () => stopPreviewStreams();
  }, [open, selectedCameraId, selectedMicId, isCallActive, devices.videoInputs.length, devices.audioInputs.length]);

  const handleTestSpeaker = async () => {
    if (testingSpeaker) return;
    setTestingSpeaker(true);
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        toast.info('Web Audio is not supported in this browser.');
        setTestingSpeaker(false);
        return;
      }
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(dest);

      const audioEl = new Audio();
      audioEl.srcObject = dest.stream;
      await applyAudioOutputDevice(audioEl, selectedSpeakerId);
      await audioEl.play();
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
      setTimeout(() => {
        try {
          audioEl.pause();
          audioEl.srcObject = null;
          ctx.close();
        } catch {}
        setTestingSpeaker(false);
      }, 550);
    } catch (err) {
      setTestingSpeaker(false);
      toast.error('Unable to play speaker test tone.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose?.()}>
      <DialogContent
        style={{ width: 'calc(100vw - 2rem)', maxWidth: '480px' }}
        className="p-5 rounded-2xl bg-card border border-border shadow-2xl"
      >
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="text-base font-bold">Audio & Video Devices</DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Configure your USB or built-in camera, microphone, and speaker.
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => refreshDeviceList(true)}
              disabled={loadingDevices}
              className="h-8 gap-1.5 text-xs rounded-lg shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingDevices ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-1 text-xs">
          {previewError && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{previewError}</span>
            </div>
          )}

          {/* Camera Selection + Live Preview */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 font-semibold text-foreground">
              <Camera className="h-3.5 w-3.5 text-primary" />
              Camera ({devices.videoInputs.length})
            </label>
            <select
              value={selectedCameraId || ''}
              onChange={(e) => {
                const id = e.target.value;
                saveMediaDevicePreferences({ cameraId: id });
                onSelectCamera?.(id);
              }}
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:border-primary"
            >
              {devices.videoInputs.length === 0 ? (
                <option value="">No camera detected (audio-only calls supported)</option>
              ) : (
                devices.videoInputs.map((d) => (
                  <option key={d.deviceId || d.label} value={d.deviceId}>
                    {d.label}
                  </option>
                ))
              )}
            </select>
            {!isCallActive && devices.videoInputs.length > 0 && (
              <div className="relative h-32 w-full rounded-xl overflow-hidden bg-zinc-950 border border-border flex items-center justify-center">
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </div>

          {/* Microphone Selection + Level Meter */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 font-semibold text-foreground">
              <Mic className="h-3.5 w-3.5 text-primary" />
              Microphone ({devices.audioInputs.length})
            </label>
            <select
              value={selectedMicId || ''}
              onChange={(e) => {
                const id = e.target.value;
                saveMediaDevicePreferences({ microphoneId: id });
                onSelectMicrophone?.(id);
              }}
              className="w-full h-9 px-3 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:border-primary"
            >
              {devices.audioInputs.length === 0 ? (
                <option value="">No microphone detected</option>
              ) : (
                devices.audioInputs.map((d) => (
                  <option key={d.deviceId || d.label} value={d.deviceId}>
                    {d.label}
                  </option>
                ))
              )}
            </select>
            {!isCallActive && devices.audioInputs.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground shrink-0">Input level:</span>
                <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-75"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Speaker / Headset Selection + Test */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 font-semibold text-foreground">
                <Volume2 className="h-3.5 w-3.5 text-primary" />
                Speaker / Headset ({devices.audioOutputs.length})
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleTestSpeaker}
                disabled={testingSpeaker}
                className="h-7 px-2.5 text-[11px] rounded-lg"
              >
                {testingSpeaker ? 'Playing...' : 'Test Speaker'}
              </Button>
            </div>
            {devices.sinkIdSupported ? (
              <select
                value={selectedSpeakerId || ''}
                onChange={(e) => {
                  const id = e.target.value;
                  saveMediaDevicePreferences({ speakerId: id });
                  onSelectSpeaker?.(id);
                }}
                className="w-full h-9 px-3 rounded-xl border border-border bg-background text-foreground text-xs outline-none focus:border-primary"
              >
                {devices.audioOutputs.length === 0 ? (
                  <option value="">System Default Speaker</option>
                ) : (
                  devices.audioOutputs.map((d) => (
                    <option key={d.deviceId || d.label} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))
                )}
              </select>
            ) : (
              <p className="text-[11px] text-muted-foreground p-2 rounded-lg bg-secondary/50">
                Speaker selection is managed by your OS/browser (setSinkId is not supported in this browser).
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="pt-2 border-t border-border flex items-center justify-between sm:justify-between">
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {isCallActive ? 'Changes apply live to active call' : 'Preferences saved automatically'}
          </span>
          <Button type="button" size="sm" onClick={onClose} className="rounded-xl h-8 px-4 text-xs">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

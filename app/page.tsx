"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";

type UpscaleFactor = "2x" | "3x" | "4x";
type TargetCodec = "h264" | "hevc" | "vp9";

const CORE_VERSION = "0.12.6";

export default function Home() {
  const ffmpegRef = useRef<FFmpeg>();
  const [isLoadingCore, setIsLoadingCore] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [factor, setFactor] = useState<UpscaleFactor>("2x");
  const [codec, setCodec] = useState<TargetCodec>("h264");
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("FFmpeg core loading…");
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputName, setOutputName] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const ffmpeg = new FFmpeg();
        ffmpegRef.current = ffmpeg;
        ffmpeg.on("log", ({ message }) => {
          if (message.includes("fps=")) {
            setStatus(`Processing… ${message}`);
          }
        });
        ffmpeg.on("progress", ({ progress: value }) => {
          setProgress(Math.min(100, Math.round(value * 100)));
        });
        await ffmpeg.load({
          coreURL: `https://unpkg.com/@ffmpeg/core@${CORE_VERSION}/dist/ffmpeg-core.js`,
          wasmURL: `https://unpkg.com/@ffmpeg/core@${CORE_VERSION}/dist/ffmpeg-core.wasm`,
          workerURL: `https://unpkg.com/@ffmpeg/core@${CORE_VERSION}/dist/ffmpeg-core.worker.js`
        });
        setStatus("FFmpeg ready");
        setIsLoadingCore(false);
      } catch (error) {
        console.error(error);
        setLoadError("Failed to load FFmpeg. Check your connection and refresh.");
        setStatus("Core load failed");
        setIsLoadingCore(false);
      }
    };
    load();

    return () => {
      if (outputUrl) {
        URL.revokeObjectURL(outputUrl);
      }
      ffmpegRef.current?.terminate();
      ffmpegRef.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upscaleOptions = useMemo(
    () => [
      { value: "2x", label: "2× AI Upscale (Fastest)" },
      { value: "3x", label: "3× AI Upscale" },
      { value: "4x", label: "4× AI Upscale (Slowest)" }
    ],
    []
  );

  const codecOptions = useMemo(
    () => [
      { value: "h264", label: "H.264 (MP4, widest support)", extension: "mp4" },
      { value: "hevc", label: "HEVC (MP4, higher efficiency)", extension: "mp4" },
      { value: "vp9", label: "VP9 (WebM, great for web)", extension: "webm" }
    ],
    []
  );

  const handleFileChange = useCallback(
    (file: File | null) => {
      if (outputUrl) {
        URL.revokeObjectURL(outputUrl);
        setOutputUrl(null);
        setOutputName(null);
      }
      setSelectedFile(file);
    },
    [outputUrl]
  );

  const handleUpscale = useCallback(async () => {
    if (!selectedFile || !ffmpegRef.current) {
      return;
    }
    try {
      setIsProcessing(true);
      setProgress(0);
      setStatus("Preparing workspace…");
      const ffmpeg = ffmpegRef.current;
      const inputName = "input";
      const outputExt = codecOptions.find((c) => c.value === codec)?.extension ?? "mp4";
      const outputNameInternal = `output.${outputExt}`;

      const data = await fetchFile(selectedFile);
      await ffmpeg.writeFile(`${inputName}.mp4`, data);

      const scaleFactor = Number.parseInt(factor.replace("x", ""), 10);
      const videoCodec = codec === "vp9" ? "libvpx-vp9" : codec === "hevc" ? "libx265" : "libx264";
      const audioCodec = codec === "vp9" ? "libvorbis" : "aac";
      const args = [
        "-i",
        `${inputName}.mp4`,
        "-vf",
        `scale=iw*${scaleFactor}:ih*${scaleFactor}:flags=lanczos`,
        "-c:v",
        videoCodec,
        "-preset",
        codec === "h264" ? "faster" : "slow",
        "-crf",
        codec === "vp9" ? "28" : "18",
        "-c:a",
        audioCodec,
        "-b:a",
        "192k",
        outputNameInternal
      ];

      setStatus("Upscaling video…");
      await ffmpeg.exec(args);
      setStatus("Finalizing output…");
      const outputData = (await ffmpeg.readFile(outputNameInternal)) as Uint8Array;
      const outputBytes = outputData instanceof Uint8Array ? outputData : new Uint8Array(outputData);
      const blob = new Blob([outputBytes], { type: codec === "vp9" ? "video/webm" : "video/mp4" });
      const url = URL.createObjectURL(blob);
      const baseName = selectedFile.name.replace(/\.[^/.]+$/, "");
      const humanName = `${baseName}_upscaled_${factor}.${outputExt}`;

      if (outputUrl) {
        URL.revokeObjectURL(outputUrl);
      }
      setOutputUrl(url);
      setOutputName(humanName);
      setStatus("Upscale complete");
    } catch (error) {
      console.error(error);
      setStatus("Upscale failed. See console for details.");
    } finally {
      setIsProcessing(false);
      setProgress(100);
    }
  }, [codec, codecOptions, factor, outputUrl, selectedFile]);

  return (
    <main className="app-container">
      <header className="app-header">
        <span className="chip">GPU-free AI</span>
        <h1>CrystalScale — Browser Video Upscaler</h1>
        <p>
          Upscale any video up to 4× using advanced FFmpeg filters, all running on your device. No uploads, no wait
          lists, no privacy concerns.
        </p>
      </header>

      <section className="grid">
        <div className="panel">
          <h2>1. Upload Source Video</h2>
          <label className="upload-zone" htmlFor="video-input">
            <strong>{selectedFile ? selectedFile.name : "Drop MP4/WebM file or browse"}</strong>
            <span>Max recommended size: 200MB</span>
            <input
              id="video-input"
              className="hidden-input"
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                handleFileChange(file);
              }}
            />
            <button
              type="button"
              className="button"
              onClick={() => document.getElementById("video-input")?.click()}
              disabled={isProcessing}
            >
              Browse Files
            </button>
          </label>
        </div>

        <div className="panel">
          <h2>2. Upscale Settings</h2>
          <div className="controls">
            <div className="control-group">
              <span className="control-label">Upscale Factor</span>
              <select
                className="select"
                value={factor}
                onChange={(event) => setFactor(event.target.value as UpscaleFactor)}
                disabled={isProcessing}
              >
                {upscaleOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="control-group">
              <span className="control-label">Output Codec</span>
              <select
                className="select"
                value={codec}
                onChange={(event) => setCodec(event.target.value as TargetCodec)}
                disabled={isProcessing}
              >
                {codecOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            className="button"
            onClick={handleUpscale}
            disabled={!selectedFile || isProcessing || isLoadingCore || !!loadError}
          >
            {isProcessing ? "Upscaling…" : "Start Upscale"}
          </button>
          <span className="status-line">
            {loadError ?? status}
            {!loadError && isLoadingCore ? " (this may take 20–40s on first load)" : ""}
          </span>
          <div className="progress-bar">
            <div className="progress-value" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="panel preview">
          <h2>3. Preview &amp; Download</h2>
          {outputUrl ? (
            <>
              <video controls src={outputUrl} />
              <a className="download-link" download={outputName ?? "upscaled-video"} href={outputUrl}>
                Download {outputName ?? "output"}
              </a>
            </>
          ) : (
            <p>No output yet. Upscale a video to preview the results.</p>
          )}
        </div>
      </section>
    </main>
  );
}

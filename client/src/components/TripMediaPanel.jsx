import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Download, FileText, Image, Upload, Video, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios";
import DialogPortal from "./DialogPortal.jsx";

const ACCEPTED_TYPES = {
  photo: "image/jpeg,image/png,image/webp,image/gif",
  video: "video/mp4,video/webm",
  document: "application/pdf,image/jpeg,image/png,image/webp,image/gif",
};

const formatBytes = (size) => {
  if (!Number.isFinite(size) || size < 0) return "Size unavailable";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const MediaThumbnail = ({ tripId, item, className = "" }) => {
  const [source, setSource] = useState("");
  useEffect(() => {
    if (item.kind !== "photo") return undefined;
    let active = true;
    let objectUrl = "";
    api.get(`/trips/${tripId}/media/${item._id}/download`, { responseType: "blob" })
      .then(({ data }) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(data);
        setSource(objectUrl);
      })
      .catch(() => {});
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [tripId, item._id, item.kind]);

  return <div className={`flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#e5efe9] to-[#f7edcf] ${className}`}>
    {source ? <img src={source} alt="" loading="lazy" className="h-full w-full object-cover" /> : item.kind === "video" ? <Video className="h-7 w-7 text-teal-700" /> : item.kind === "document" ? <FileText className="h-7 w-7 text-teal-700" /> : <Image className="h-7 w-7 text-teal-700" />}
  </div>;
};

MediaThumbnail.propTypes = { tripId: PropTypes.string.isRequired, item: PropTypes.object.isRequired, className: PropTypes.string };

const TripMediaPanel = ({ tripId, isTripEnded = false }) => {
  const [items, setItems] = useState([]);
  const [configured, setConfigured] = useState(false);
  const [maxFileSizeBytes, setMaxFileSizeBytes] = useState(20 * 1024 * 1024);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [kind, setKind] = useState("photo");
  const [album, setAlbum] = useState("General");
  const [filter, setFilter] = useState("all");
  const [albumFilter, setAlbumFilter] = useState("all");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const fileInputRef = useRef(null);

  const loadMedia = useCallback(async () => {
    try {
      setLoadError("");
      const response = await api.get(`/trips/${tripId}/media`);
      setItems(Array.isArray(response.data?.items) ? response.data.items : []);
      setConfigured(Boolean(response.data?.configured));
      setMaxFileSizeBytes(Number(response.data?.maxFileSizeBytes || 20 * 1024 * 1024));
    } catch (requestError) {
      setLoadError(requestError?.response?.data?.message || "Trip media could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadMedia();
  }, [loadMedia]);

  useEffect(
    () => () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    },
    [preview]
  );

  useEffect(() => {
    if (!preview) return undefined;
    const closeOnEscape = (event) => { if (event.key === "Escape") setPreview(null); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [preview]);

  const albums = useMemo(
    () => [...new Set(items.map((item) => item.album).filter(Boolean))].sort(),
    [items]
  );
  const visibleItems = useMemo(
    () =>
      items.filter(
        (item) =>
          (filter === "all" || item.kind === filter) &&
          (albumFilter === "all" || item.album === albumFilter)
      ),
    [items, filter, albumFilter]
  );

  const handleUpload = async (event) => {
    event.preventDefault();
    if (!file) {
      setUploadError("Choose a file before uploading.");
      return;
    }
    if (file.size > maxFileSizeBytes) {
      setUploadError(`File exceeds the ${formatBytes(maxFileSizeBytes)} upload limit.`);
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("kind", kind);
    formData.append("album", album.trim() || "General");
    setUploading(true);
    setUploadError("");
    try {
      await api.post(`/trips/${tripId}/media`, formData);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success("File shared with trip members");
      await loadMedia();
    } catch (requestError) {
      setUploadError(
        requestError?.response?.data?.message ||
          "Upload failed. Check storage configuration and try again."
      );
    } finally {
      setUploading(false);
    }
  };

  const downloadMedia = async (item, shouldPreview = false) => {
    try {
      const response = await api.get(
        `/trips/${tripId}/media/${item._id}/download`,
        { responseType: "blob" }
      );
      const objectUrl = URL.createObjectURL(response.data);
      if (shouldPreview && ["image/", "video/"].some((prefix) => item.mediaType.startsWith(prefix))) {
        setPreview({ url: objectUrl, mediaType: item.mediaType, name: item.originalName });
        return;
      }
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = item.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (requestError) {
      toast.error(requestError?.response?.data?.message || "File could not be downloaded.");
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-2">
        <Image className="mt-0.5 h-4 w-4 text-teal-700" />
        <div>
          <h2 className="text-base font-bold text-slate-900">Albums &amp; shared files</h2>
          <p className="mt-1 text-xs text-slate-500">
            Share photos, videos, tickets, confirmations, and receipts with trip members.
          </p>
        </div>
      </div>

      {!configured && (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900" role="status">
          Trip media storage is not configured. Photos and documents are unavailable until the backend
          has a persistent <code>TRIP_MEDIA_STORAGE_PATH</code>. Google Drive/Photos OAuth is not
          connected.
        </p>
      )}
      {configured && (
        <p className="mt-3 text-[11px] text-slate-500" role="status">
          Files use the configured local backend volume. Google Drive/Photos OAuth is not connected.
        </p>
      )}
      {loadError && <p className="mt-3 text-xs text-rose-700" role="alert">{loadError}</p>}

      {!isTripEnded && (
        <form onSubmit={handleUpload} className="mt-4 space-y-3 rounded-xl bg-slate-50 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[11px] font-medium text-slate-600">
              File type
              <select
                value={kind}
                onChange={(event) => setKind(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              >
                <option value="photo">Photo</option>
                <option value="video">Video</option>
                <option value="document">Document</option>
              </select>
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Album
              <input
                value={album}
                onChange={(event) => setAlbum(event.target.value)}
                maxLength={60}
                placeholder="General"
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
            </label>
          </div>
          <label className="block text-[11px] font-medium text-slate-600">
            Select a file (max {formatBytes(maxFileSizeBytes)})
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES[kind]}
              onChange={(event) => setFile(event.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-teal-800"
            />
          </label>
          {uploadError && <p className="text-xs text-rose-700" role="alert">{uploadError}</p>}
          <button
            type="submit"
            disabled={uploading || !configured}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploading ? "Uploading..." : "Share file"}
          </button>
        </form>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor={`media-kind-${tripId}`}>Filter files by type</label>
        <select
          id={`media-kind-${tripId}`}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
        >
          <option value="all">All files</option>
          <option value="photo">Photos</option>
          <option value="video">Videos</option>
          <option value="document">Documents</option>
        </select>
        <label className="sr-only" htmlFor={`media-album-${tripId}`}>Filter by album</label>
        <select
          id={`media-album-${tripId}`}
          value={albumFilter}
          onChange={(event) => setAlbumFilter(event.target.value)}
          className="max-w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
        >
          <option value="all">All albums</option>
          {albums.map((albumName) => <option key={albumName} value={albumName}>{albumName}</option>)}
        </select>
      </div>

      {albums.length > 0 && <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {albums.map((albumName) => {
          const albumItems = items.filter((item) => item.album === albumName);
          return <button key={albumName} type="button" onClick={() => setAlbumFilter(albumName)} aria-pressed={albumFilter === albumName} className={`overflow-hidden rounded-xl border text-left transition hover:-translate-y-0.5 hover:shadow-md ${albumFilter === albumName ? "border-teal-500 ring-2 ring-teal-500/20" : "border-slate-200"}`}>
            <MediaThumbnail tripId={tripId} item={albumItems[0]} className="aspect-[16/9]" />
            <span className="block truncate px-2.5 pt-2 text-xs font-bold text-slate-800">{albumName}</span><span className="block px-2.5 pb-2 text-[10px] text-slate-500">{albumItems.length} item{albumItems.length === 1 ? "" : "s"}</span>
          </button>;
        })}
      </div>}

      {loading ? (
        <div className="mt-3 h-24 animate-pulse rounded-xl bg-slate-100" />
      ) : visibleItems.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-xs text-slate-500">
          No files in this view yet.
        </p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <li key={item._id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
              <button type="button" onClick={() => downloadMedia(item, item.kind !== "document")} aria-label={`Preview ${item.originalName}`} className="block w-full"><MediaThumbnail tripId={tripId} item={item} className="aspect-[16/9] w-full" /></button>
              <div className="flex min-w-0 items-center justify-between gap-2 p-3">
              <div className="flex min-w-0 items-start gap-2">
                {item.kind === "video" ? (
                  <Video className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                ) : item.kind === "document" ? (
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                ) : (
                  <Image className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-800" title={item.originalName}>
                    {item.originalName}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {item.album} · {formatBytes(item.sizeBytes)} · {item.uploaderName || "Trip member"}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {item.createdAt ? new Date(item.createdAt).toLocaleString() : "Date unavailable"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => downloadMedia(item, item.kind !== "document")}
                aria-label={`${item.kind === "document" ? "Download" : "View or download"} ${item.originalName}`}
                className="shrink-0 rounded-lg p-2 text-teal-700 hover:bg-teal-50"
              >
                <Download className="h-4 w-4" />
              </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {preview && (
      <DialogPortal>
      <div
          className="z-[9999] flex h-full w-full items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${preview.name}`}
          onClick={() => setPreview(null)}
        >
          <button
            type="button"
            onClick={() => setPreview(null)}
            aria-label="Close preview"
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          {preview.mediaType.startsWith("video/") ? (
            <video
              src={preview.url}
              controls
              autoPlay
              className="max-h-[85vh] max-w-full rounded-xl"
              onClick={(event) => event.stopPropagation()}
            />
          ) : (
            <img
              src={preview.url}
              alt={preview.name}
              className="max-h-[85vh] max-w-full rounded-xl object-contain"
              onClick={(event) => event.stopPropagation()}
            />
          )}
        </div>
      </DialogPortal>
      )}
    </section>
  );
};

TripMediaPanel.propTypes = {
  tripId: PropTypes.string.isRequired,
  isTripEnded: PropTypes.bool,
};

export default TripMediaPanel;

import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Edit3,
  Eye,
  Film,
  Frame,
  Grid,
  Image as ImageIcon,
  List,
  ListPlus,
  Maximize,
  Monitor,
  MoreVertical,
  Move,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MediaAspectRatio,
  MediaAsset,
  MediaCategory,
  MediaType,
  Playlist,
} from '../types/signage';
import { MediaThumbnail, formatDuration } from '../components/ui/MediaThumbnail';
import { Modal } from '../components/ui/Modal';

const CATEGORIES: ('All' | MediaCategory)[] = [
  'All',
  'University Admissions',
  'Events',
  'Workshops',
  'Placements',
  'Student Activities',
  'Announcements',
];

interface MediaLibraryPageProps {
  mediaAssets: MediaAsset[];
  playlists: Playlist[];
  currentUserName?: string;
  openUploadSignal: number;
  onAddMedia: (asset: MediaAsset, file?: File | null) => void;
  onUpdateMedia: (asset: MediaAsset) => void;
  onDeleteMedia: (id: string) => void;
  onAddToPlaylist: (playlistId: string, mediaId: string) => void;
}

type FitMode = 'fill' | 'fit';

/** Pan offset in fractions of the preview frame (1 = full frame width/height). */
interface FitOffset {
  x: number;
  y: number;
}

/** Exact pixel size every TV / Standy of that ratio uses. */
const TARGET_PX: Record<MediaAspectRatio, { w: number; h: number }> = {
  '16:9': { w: 1920, h: 1080 },
  '9:16': { w: 1080, h: 1920 },
};

/**
 * Bake the chosen fit (fill + zoom + pan, or whole-image over a blurred fill) straight
 * into the file at the exact target screen resolution. Players just display the result,
 * so the image fits the screen on every platform (kiosk, Android TV, webOS) unchanged.
 * The canvas transform below matches the on-screen preview one-for-one (WYSIWYG).
 */
async function bakeSignageImage(
  file: File,
  aspectRatio: MediaAspectRatio,
  mode: FitMode,
  zoom: number,
  offset: FitOffset
): Promise<File> {
  if (!file.type.startsWith('image/')) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const { w: TW, h: TH } = TARGET_PX[aspectRatio];
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) {
        resolve(file);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = TW;
      canvas.height = TH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (mode === 'fit') {
        // Blurred, darkened cover copy fills the bars — same look as the TV letterbox.
        const cover = Math.max(TW / iw, TH / ih) * 1.1;
        ctx.filter = 'blur(24px) brightness(0.55)';
        ctx.drawImage(img, (TW - iw * cover) / 2, (TH - ih * cover) / 2, iw * cover, ih * cover);
        ctx.filter = 'none';
        const contain = Math.min(TW / iw, TH / ih);
        ctx.drawImage(img, (TW - iw * contain) / 2, (TH - ih * contain) / 2, iw * contain, ih * contain);
      } else {
        const scale = Math.max(TW / iw, TH / ih) * zoom;
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, (TW - dw) / 2 + offset.x * TW, (TH - dh) / 2 + offset.y * TH, dw, dh);
      }

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const cleanName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';
          resolve(new File([blob], cleanName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.92
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

/** Clamp panning so Fill mode can never reveal empty edges (mirrors the bake math). */
function clampFitOffset(
  offset: FitOffset,
  imgW: number,
  imgH: number,
  aspectRatio: MediaAspectRatio,
  zoom: number
): FitOffset {
  const { w: TW, h: TH } = TARGET_PX[aspectRatio];
  const scale = Math.max(TW / imgW, TH / imgH) * zoom;
  const maxFx = Math.max(0, (imgW * scale - TW) / 2 / TW);
  const maxFy = Math.max(0, (imgH * scale - TH) / 2 / TH);
  return {
    x: Math.min(maxFx, Math.max(-maxFx, offset.x)),
    y: Math.min(maxFy, Math.max(-maxFy, offset.y)),
  };
}

export const MediaLibraryPage: React.FC<MediaLibraryPageProps> = ({
  mediaAssets,
  playlists,
  currentUserName,
  openUploadSignal,
  onAddMedia,
  onUpdateMedia,
  onDeleteMedia,
  onAddToPlaylist,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | MediaCategory>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | MediaType>('All');
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d'>('all');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [dragOverZone, setDragOverZone] = useState(false);

  // Modals
  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [editAsset, setEditAsset] = useState<MediaAsset | null>(null);
  const [playlistTargetAsset, setPlaylistTargetAsset] = useState<MediaAsset | null>(null);
  const [confirmDeleteAsset, setConfirmDeleteAsset] = useState<MediaAsset | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>(playlists[0]?.id || '');

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-media-menu]')) {
        setOpenMenuId(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openMenuId]);

  // Upload Form State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadType, setUploadType] = useState<MediaType>('Image');
  const [uploadAspectRatio, setUploadAspectRatio] = useState<MediaAspectRatio>('16:9');
  const [ratioManuallyChosen, setRatioManuallyChosen] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<MediaCategory>('University Admissions');
  const [uploadDuration, setUploadDuration] = useState('30');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | undefined>(undefined);
  const [uploadFileSize, setUploadFileSize] = useState('2.4 MB');
  const [uploadError, setUploadError] = useState('');

  // Image fit controls (how the picture is fitted to the target screen)
  const [fitMode, setFitMode] = useState<FitMode>('fill');
  const [fitZoom, setFitZoom] = useState(1);
  const [fitOffset, setFitOffset] = useState<FitOffset>({ x: 0, y: 0 });
  const [imgNatural, setImgNatural] = useState<{ w: number; h: number } | null>(null);
  const [baking, setBaking] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const fitZoomRef = useRef(1);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
    frameW: number;
    frameH: number;
  } | null>(null);

  const applyZoom = (z: number) => {
    const nz = Math.min(4, Math.max(1, z));
    fitZoomRef.current = nz;
    setFitZoom(nz);
    if (imgNatural) {
      setFitOffset((o) => clampFitOffset(o, imgNatural.w, imgNatural.h, uploadAspectRatio, nz));
    }
  };

  const resetFitAdjust = () => {
    fitZoomRef.current = 1;
    setFitZoom(1);
    setFitOffset({ x: 0, y: 0 });
  };

  // Mouse wheel zooms the preview. Needs a native listener: React's onWheel is passive
  // and preventDefault() there can't stop the modal from scrolling.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || uploadType !== 'Image' || fitMode !== 'fill' || !imgNatural) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyZoom(fitZoomRef.current * (1 - e.deltaY * 0.0012));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageRef.current, uploadType, fitMode, imgNatural, uploadAspectRatio]);

  // Edit Form State
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<MediaCategory>('Announcements');
  const [editDescription, setEditDescription] = useState('');

  useEffect(() => {
    if (openUploadSignal > 0) {
      setUploadOpen(true);
    }
  }, [openUploadSignal]);

  const loadImageInfo = (
    file: File
  ): Promise<{ ratio: MediaAspectRatio; w: number; h: number } | null> => {
    if (!file.type.startsWith('image/')) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        resolve({ ratio: h > w ? '9:16' : '16:9', w, h });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  };

  // Drag to reposition the image in Fill mode (mouse or touch on the preview stage).
  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (uploadType !== 'Image' || fitMode !== 'fill' || !imgNatural) return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: fitOffset.x,
      baseY: fitOffset.y,
      frameW: rect.width,
      frameH: rect.height,
    };
    el.setPointerCapture(e.pointerId);
  };

  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || !imgNatural) return;
    setFitOffset(
      clampFitOffset(
        {
          x: d.baseX + (e.clientX - d.startX) / d.frameW,
          y: d.baseY + (e.clientY - d.startY) / d.frameH,
        },
        imgNatural.w,
        imgNatural.h,
        uploadAspectRatio,
        fitZoomRef.current
      )
    );
  };

  const onStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };

  const handleFileChosen = async (file: File) => {
    const isVid = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(file.name);

    // Max limits: 20 MB for Images, 30 MB for Videos
    if (!isVid && file.size > 20 * 1024 * 1024) {
      setUploadError(`Image size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 20 MB maximum limit.`);
      return;
    }
    if (isVid && file.size > 30 * 1024 * 1024) {
      setUploadError(`Video size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 30 MB maximum limit.`);
      return;
    }

    setUploadError('');
    setUploadFileName(file.name);
    if (!uploadTitle) {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      setUploadTitle(cleanName);
    }
    setUploadType(isVid ? 'Video' : 'Image');

    setImgNatural(null);
    if (!isVid) {
      const info = await loadImageInfo(file);
      if (info) {
        setImgNatural({ w: info.w, h: info.h });
        if (!ratioManuallyChosen) {
          setUploadAspectRatio(info.ratio);
        }
      }
    }

    // Keep the untouched original; the fit is baked into the file when the form is
    // submitted, so the preview always shows exactly what will be uploaded.
    resetFitAdjust();
    setFitMode('fill');
    setSelectedFile(file);
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    setUploadFileSize(`${Math.max(0.1, Number(sizeMb))} MB`);

    const objUrl = URL.createObjectURL(file);
    setUploadPreviewUrl(objUrl);
  };

  const resetUploadForm = () => {
    setSelectedFile(null);
    setUploadTitle('');
    setUploadFileName('');
    setUploadType('Image');
    setUploadAspectRatio('16:9');
    setRatioManuallyChosen(false);
    setUploadCategory('University Admissions');
    setUploadDuration('30');
    setUploadDescription('');
    setUploadPreviewUrl(undefined);
    setUploadFileSize('2.4 MB');
    setUploadError('');
    setFitMode('fill');
    resetFitAdjust();
    setImgNatural(null);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTitle.trim()) {
      setUploadError('Please enter a display title for this media asset.');
      return;
    }
    if (baking) return;

    // Bake the on-screen fit (auto-fit crop or whole-image-with-blur) into the
    // exact TV resolution, so every player shows it exactly like the preview.
    let finalFile = selectedFile;
    if (uploadType === 'Image' && selectedFile) {
      setBaking(true);
      try {
        finalFile = await bakeSignageImage(
          selectedFile,
          uploadAspectRatio,
          fitMode,
          fitZoom,
          fitOffset
        );
      } finally {
        setBaking(false);
      }
    }

    const bakedExtension = finalFile
      ? finalFile.name.includes('.')
        ? finalFile.name.slice(finalFile.name.lastIndexOf('.') + 1)
        : uploadType === 'Video'
          ? 'mp4'
          : 'jpg'
      : uploadType === 'Video'
        ? 'mp4'
        : 'jpg';
    const newAsset: MediaAsset = {
      id: `med-${Date.now().toString().slice(-4)}`,
      fileName:
        (finalFile?.name || uploadFileName.trim()) ||
        `${uploadTitle.toLowerCase().replace(/\s+/g, '-')}.${bakedExtension}`,
      title: uploadTitle.trim(),
      type: uploadType,
      category: uploadCategory,
      uploadDate: new Date().toISOString().substring(0, 10),
      durationSeconds: uploadType === 'Video' ? Math.max(5, Number(uploadDuration) || 30) : undefined,
      fileSize: finalFile
        ? `${Math.max(0.1, Number((finalFile.size / (1024 * 1024)).toFixed(1)))} MB`
        : uploadFileSize,
      dimensions: uploadAspectRatio === '9:16' ? '1080 × 1920' : '1920 × 1080',
      aspectRatio: uploadAspectRatio,
      thumbnailUrl: uploadPreviewUrl,
      fileUrl: uploadPreviewUrl,
      accentTone: uploadType === 'Video' ? 'secondary' : 'primary',
      uploadedBy: currentUserName || 'Signed-in user',
      description: uploadDescription.trim() || 'Uploaded via CampusCast Media Library.',
    };
    onAddMedia(newAsset, finalFile);
    setUploadOpen(false);
    resetUploadForm();
  };

  const filteredAssets = mediaAssets.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.fileName.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q);
    const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;
    const matchesType = typeFilter === 'All' || item.type === typeFilter;

    let matchesDate = true;
    if (dateFilter !== 'all') {
      const refTime = new Date('2026-11-23').getTime();
      const itemTime = new Date(item.uploadDate).getTime();
      const diffDays = (refTime - itemTime) / (1000 * 60 * 60 * 24);
      matchesDate = dateFilter === '7d' ? diffDays <= 7 : diffDays <= 30;
    }

    return matchesSearch && matchesCat && matchesType && matchesDate;
  });

  const openEditModal = (asset: MediaAsset) => {
    setEditAsset(asset);
    setEditTitle(asset.title);
    setEditCategory(asset.category);
    setEditDescription(asset.description || '');
    setOpenMenuId(null);
  };

  const handleEditSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAsset || !editTitle.trim()) return;
    onUpdateMedia({
      ...editAsset,
      title: editTitle.trim(),
      category: editCategory,
      description: editDescription.trim(),
    });
    setEditAsset(null);
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar & Upload Dropzone */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="type-section-title text-[#290044]">
            Campus media assets
          </h2>
          <p className="type-support text-[#645573]">
            Upload posters, promotional reels, and official notices for campus playlists.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center p-1 bg-white border border-[#E6E0EC] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-2 rounded-md transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[#500071] text-white'
                  : 'text-[#645573] hover:text-[#290044]'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`p-2 rounded-md transition-colors ${
                viewMode === 'list'
                  ? 'bg-[#500071] text-white'
                  : 'text-[#645573] hover:text-[#290044]'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#500071] text-white type-button hover:bg-[#8A2A78] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Upload media
          </button>
        </div>
      </div>

      {/* Drag & Drop Quick Upload Strip */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverZone(true);
        }}
        onDragLeave={() => setDragOverZone(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOverZone(false);
          const droppedFile = e.dataTransfer.files?.[0];
          if (droppedFile) {
            handleFileChosen(droppedFile);
          }
          setUploadOpen(true);
        }}
        onClick={() => setUploadOpen(true)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setUploadOpen(true);
        }}
        className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${
          dragOverZone
            ? 'border-[#8A2A78] bg-[#EEE3B0]/30'
            : 'border-[#D7CEE0] bg-white hover:border-[#8A2A78] hover:bg-[#FAF8FC]'
        }`}
      >
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#EEE3B0]/65 text-[#290044] flex items-center justify-center shrink-0">
            <Upload className="w-5 h-5" />
          </div>
          <div className="text-center sm:text-left">
            <p className="text-sm font-semibold text-[#290044]">
              Drag and drop posters or promotional videos here
            </p>
            <p className="text-xs text-[#645573]">
              Supports 4K/1080p JPG, PNG, and MP4 reels (previews play directly in your browser)
            </p>
          </div>
        </div>
      </div>

      {/* Filters Row */}
      <div className="bg-white border border-[#E8E2EE] rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6E607D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by file name, title, or category..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF8FC] border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78] focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center p-1 bg-[#FAF8FC] border border-[#E8E2EE] rounded-lg">
              {(['All', 'Image', 'Video'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    typeFilter === t
                      ? 'bg-[#500071] text-white'
                      : 'text-[#645573] hover:text-[#290044]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#645573]" />
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as 'all' | '7d' | '30d')}
                aria-label="Filter by upload date"
                className="px-2.5 py-1.5 text-xs bg-[#FAF8FC] border border-[#E8E2EE] rounded-lg text-[#290044] focus:outline-none focus:border-[#8A2A78]"
              >
                <option value="all">All Dates</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#F1ECF6]">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#EEE3B0] text-[#290044] font-semibold'
                  : 'text-[#645573] hover:bg-[#FAF8FC] hover:text-[#290044]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State or Results */}
      {filteredAssets.length === 0 ? (
        <div className="bg-white border border-[#E6E0EC] rounded-xl p-12 text-center shadow-[0_1px_2px_rgba(41,0,68,0.04)]">
          <ImageIcon className="w-10 h-10 text-[#8A2A78]/50 mx-auto mb-3" />
          <h3 className="type-card-title text-[#290044]">No media assets found</h3>
          <p className="mt-1 type-support text-[#645573]">
            Adjust your search filters or upload a new campus poster or video.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategoryFilter('All');
              setTypeFilter('All');
              setDateFilter('all');
            }}
            className="mt-4 px-4 py-2 rounded-lg bg-[#500071] text-white type-button hover:bg-[#8A2A78]"
          >
            Reset filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredAssets.map((asset) => (
            <article
              key={asset.id}
              className={`group relative bg-white border border-[#E6E0EC] rounded-xl shadow-[0_1px_2px_rgba(41,0,68,0.04)] hover:border-[#8A2A78]/50 hover:shadow-sm transition-all flex flex-col ${
                openMenuId === asset.id ? 'z-20' : ''
              }`}
            >
              <div
                className="p-3 pb-0 cursor-pointer"
                onClick={() => setPreviewAsset(asset)}
              >
                <MediaThumbnail
                  src={asset.thumbnailUrl}
                  alt={asset.title}
                  type={asset.type}
                  durationSeconds={asset.durationSeconds}
                  accentTone={asset.accentTone}
                />
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      onClick={() => setPreviewAsset(asset)}
                      className="type-card-title text-[#290044] line-clamp-2 cursor-pointer hover:text-[#500071]"
                    >
                      {asset.title}
                    </h3>
                    <div className="relative flex items-center gap-0.5 shrink-0" data-media-menu>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          setConfirmDeleteAsset(asset);
                        }}
                        title={`Delete ${asset.title}`}
                        aria-label={`Delete ${asset.title}`}
                        className="p-1.5 rounded-md text-[#645573] hover:text-rose-700 hover:bg-rose-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A2A78]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenuId((cur) => (cur === asset.id ? null : asset.id))
                        }
                        aria-label={`More actions for ${asset.title}`}
                        aria-expanded={openMenuId === asset.id}
                        className="p-1.5 rounded-md text-[#645573] hover:text-[#290044] hover:bg-[#FAF8FC] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A2A78]"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {openMenuId === asset.id && (
                        <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-[#E8E2EE] rounded-lg shadow-lg py-1 z-30 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewAsset(asset);
                              setOpenMenuId(null);
                            }}
                            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-[#FAF8FC] text-[#290044]"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#500071]" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(asset)}
                            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-[#FAF8FC] text-[#290044]"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#500071]" />
                            Edit details
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPlaylistTargetAsset(asset);
                              setSelectedPlaylistId(playlists[0]?.id || '');
                              setOpenMenuId(null);
                            }}
                            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-[#FAF8FC] text-[#290044]"
                          >
                            <ListPlus className="w-3.5 h-3.5 text-[#500071]" />
                            Add to playlist
                          </button>
                          <div className="my-1 border-t border-[#F1ECF6]" />
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteAsset(asset);
                              setOpenMenuId(null);
                            }}
                            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-50 text-rose-700 font-medium"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete media
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] font-mono text-[#6E607D] truncate">
                    {asset.fileName}
                  </p>
                </div>

                {/* Unboxed Metadata with typographic separators */}
                <div className="pt-2.5 border-t border-[#F1ECF6] space-y-1 text-[11px] text-[#645573]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#500071] truncate">{asset.category}</span>
                    <span className="font-mono tabular-nums shrink-0">{asset.fileSize}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 tabular-nums">
                    <span className="flex items-center gap-1.5 truncate">
                      <span>
                        {asset.type}
                        {asset.type === 'Video' && asset.durationSeconds
                          ? ` · ${formatDuration(asset.durationSeconds)}`
                          : ` · ${asset.dimensions}`}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 ${
                          (asset.aspectRatio ||
                            (asset.dimensions?.includes('1080 × 1920') ? '9:16' : '16:9')) === '9:16'
                            ? 'bg-[#8A2A78]/15 text-[#8A2A78]'
                            : 'bg-[#500071]/10 text-[#500071]'
                        }`}
                      >
                        {asset.aspectRatio ||
                          (asset.dimensions?.includes('1080 × 1920') ? '9:16' : '16:9')}
                      </span>
                    </span>
                    <span className="font-mono shrink-0">{asset.uploadDate}</span>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-[#E8E2EE] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E2EE] bg-[#FAF8FC] text-[11px] font-semibold text-[#645573]">
                  <th className="py-3 px-4">Asset</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Upload Date</th>
                  <th className="py-3 px-4">Duration / Size</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1ECF6] text-xs">
                {filteredAssets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-[#FAF8FC] transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-16 shrink-0">
                          <MediaThumbnail
                            src={asset.thumbnailUrl}
                            alt={asset.title}
                            type={asset.type}
                            durationSeconds={asset.durationSeconds}
                            accentTone={asset.accentTone}
                            showDuration={false}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#290044] truncate max-w-xs">
                            {asset.title}
                          </p>
                          <p className="text-[11px] font-mono text-[#6E607D] truncate max-w-xs">
                            {asset.fileName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#290044]">
                      <span className="inline-flex items-center gap-1.5">
                        {asset.type === 'Video' ? (
                          <Film className="w-3.5 h-3.5 text-[#8A2A78]" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5 text-[#500071]" />
                        )}
                        {asset.type}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#500071] font-medium">{asset.category}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#645573]">
                      {asset.uploadDate}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#645573]">
                      {asset.durationSeconds ? `${formatDuration(asset.durationSeconds)} · ` : ''}
                      {asset.fileSize}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewAsset(asset)}
                          title="Preview"
                          className="p-1.5 rounded-md text-[#500071] hover:bg-[#EEE3B0]/40"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(asset)}
                          title="Edit details"
                          className="p-1.5 rounded-md text-[#500071] hover:bg-[#EEE3B0]/40"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlaylistTargetAsset(asset);
                            setSelectedPlaylistId(playlists[0]?.id || '');
                          }}
                          title="Add to playlist"
                          className="p-1.5 rounded-md text-[#500071] hover:bg-[#EEE3B0]/40"
                        >
                          <ListPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAsset(asset)}
                          title="Delete media"
                          aria-label={`Delete ${asset.title}`}
                          className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upload Media Modal */}
      <Modal
        isOpen={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          resetUploadForm();
        }}
        title="Upload Media Asset"
        subtitle="Select an image or video file to upload directly to CampusCast storage and MySQL"
        size="lg"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#290044] inline-flex items-center gap-1.5">
                  {uploadAspectRatio === '9:16' ? (
                    <>
                      <Smartphone className="w-3.5 h-3.5 text-[#8A2A78]" />
                      Standy Preview (9:16 Portrait)
                    </>
                  ) : (
                    <>
                      <Monitor className="w-3.5 h-3.5 text-[#500071]" />
                      TV Preview (16:9 Landscape)
                    </>
                  )}
                </span>
                <span className="font-mono text-[#645573]">
                  {uploadAspectRatio === '9:16' ? '1080 × 1920' : '1920 × 1080'}
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileChosen(file);
                }}
                className="hidden"
              />
              <div
                className={`rounded-xl border border-[#E8E2EE] p-3 flex flex-col items-center justify-center transition-colors ${
                  uploadPreviewUrl ? 'bg-[#1A1025]' : 'bg-[#FAF8FC]'
                }`}
              >
                {uploadPreviewUrl && uploadType === 'Image' ? (
                  <>
                    {/* Interactive fit stage: what you see here is exactly what gets baked. */}
                    <div
                      ref={stageRef}
                      onPointerDown={onStagePointerDown}
                      onPointerMove={onStagePointerMove}
                      onPointerUp={onStagePointerEnd}
                      onPointerCancel={onStagePointerEnd}
                      className={`relative overflow-hidden rounded-lg border-2 border-[#8A2A78]/60 bg-[#290044] touch-none select-none ${
                        uploadAspectRatio === '9:16' ? 'w-[175px] aspect-[9/16]' : 'w-full aspect-video'
                      } ${fitMode === 'fill' ? 'cursor-grab active:cursor-grabbing' : ''}`}
                    >
                      {fitMode === 'fit' ? (
                        <>
                          {/* Same look as the baked file: blurred + darkened cover copy behind. */}
                          <img
                            src={uploadPreviewUrl}
                            alt=""
                            aria-hidden="true"
                            draggable={false}
                            className="absolute inset-0 w-full h-full object-cover"
                            style={{ filter: 'blur(14px) brightness(0.55)', transform: 'scale(1.1)' }}
                          />
                          <img
                            src={uploadPreviewUrl}
                            alt="Selected file preview"
                            draggable={false}
                            className="absolute inset-0 w-full h-full object-contain"
                          />
                        </>
                      ) : (
                        <img
                          src={uploadPreviewUrl}
                          alt="Selected file preview"
                          draggable={false}
                          className="absolute inset-0 w-full h-full object-cover select-none"
                          style={{
                            transform: `translate(${fitOffset.x * 100}%, ${fitOffset.y * 100}%) scale(${fitZoom})`,
                          }}
                        />
                      )}
                    </div>
                    <div
                      className={`mt-2.5 space-y-1.5 ${
                        uploadAspectRatio === '9:16' ? 'w-[175px]' : 'w-full'
                      }`}
                    >
                      <div
                        className={`grid gap-1.5 ${
                          uploadAspectRatio === '9:16' ? 'grid-cols-1' : 'grid-cols-2'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setFitMode('fill')}
                          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                            fitMode === 'fill'
                              ? 'bg-[#EEE3B0] text-[#290044]'
                              : 'bg-white/10 text-white border border-white/20 hover:bg-white/20'
                          }`}
                        >
                          <Maximize className="w-3.5 h-3.5" />
                          Auto Fit to Screen
                        </button>
                        <button
                          type="button"
                          onClick={() => setFitMode('fit')}
                          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                            fitMode === 'fit'
                              ? 'bg-[#EEE3B0] text-[#290044]'
                              : 'bg-white/10 text-white border border-white/20 hover:bg-white/20'
                          }`}
                        >
                          <Frame className="w-3.5 h-3.5" />
                          Show Whole Image
                        </button>
                      </div>
                      {fitMode === 'fill' && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] text-[#CBBFD8] min-w-0">
                            <Move className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              Drag to move · scroll to zoom · {Math.round(fitZoom * 100)}%
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={resetFitAdjust}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold text-[#EEE3B0] bg-white/10 border border-white/20 hover:bg-white/20 shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Reset
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                ) : uploadPreviewUrl ? (
                  <>
                    <div
                      className={`relative overflow-hidden rounded-lg border-2 border-[#8A2A78]/60 bg-[#290044] ${
                        uploadAspectRatio === '9:16' ? 'w-[175px] aspect-[9/16]' : 'w-full aspect-video'
                      }`}
                    >
                      <video
                        src={uploadPreviewUrl}
                        controls
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-2 text-[11px] font-semibold text-[#EEE3B0] hover:underline"
                    >
                      Change file ({uploadFileName})
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full rounded-lg border-2 border-dashed border-[#D7CEE0] hover:border-[#8A2A78] bg-white/80 p-4 transition-all flex flex-col items-center justify-center"
                  >
                    <Upload className="w-6 h-6 text-[#500071] mb-2" />
                    <span className="text-xs font-semibold text-[#290044] text-center">
                      {uploadFileName || 'Choose Image or Video File'}
                    </span>
                    <span className="text-[11px] text-[#645573] mt-1 text-center">
                      {uploadAspectRatio === '9:16'
                        ? 'Vertical Standy · 9:16 · Max 20/30 MB'
                        : 'Landscape TV · 16:9 · Max 20/30 MB'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#290044] mb-1">
                  Target Screen Ratio *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUploadAspectRatio('16:9');
                      setRatioManuallyChosen(true);
                      resetFitAdjust();
                    }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      uploadAspectRatio === '16:9'
                        ? 'bg-[#500071] text-white border-[#500071] shadow-xs'
                        : 'bg-[#FAF8FC] text-[#290044] border-[#E8E2EE] hover:border-[#8A2A78]'
                    }`}
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold leading-tight">
                        TV Landscape
                      </span>
                      <span
                        className={`block text-[10px] font-mono ${
                          uploadAspectRatio === '16:9' ? 'text-[#EEE3B0]' : 'text-[#645573]'
                        }`}
                      >
                        16:9 · 1920×1080
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setUploadAspectRatio('9:16');
                      setRatioManuallyChosen(true);
                      resetFitAdjust();
                    }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      uploadAspectRatio === '9:16'
                        ? 'bg-[#500071] text-white border-[#500071] shadow-xs'
                        : 'bg-[#FAF8FC] text-[#290044] border-[#E8E2EE] hover:border-[#8A2A78]'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold leading-tight">
                        Standy Portrait
                      </span>
                      <span
                        className={`block text-[10px] font-mono ${
                          uploadAspectRatio === '9:16' ? 'text-[#EEE3B0]' : 'text-[#645573]'
                        }`}
                      >
                        9:16 · 1080×1920
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#290044] mb-1">
                  Display Title *
                </label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => {
                    setUploadTitle(e.target.value);
                    setUploadError('');
                  }}
                  placeholder="e.g., Convocation 2026 Hall Directions"
                  className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#290044] mb-1">
                    Media Type
                  </label>
                  <select
                    value={uploadType}
                    onChange={(e) => setUploadType(e.target.value as MediaType)}
                    className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
                  >
                    <option value="Image">Image</option>
                    <option value="Video">Video</option>
                  </select>
                </div>

                {uploadType === 'Video' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#290044] mb-1">
                      Duration (sec)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={600}
                      value={uploadDuration}
                      onChange={(e) => setUploadDuration(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg font-mono focus:outline-none focus:border-[#8A2A78]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#290044] mb-1">
                  Category
                </label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value as MediaCategory)}
                  className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#290044] mb-1">
              Description / Signage Notes
            </label>
            <textarea
              rows={2}
              value={uploadDescription}
              onChange={(e) => setUploadDescription(e.target.value)}
              placeholder="Optional context for playlist editors..."
              className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
            />
          </div>

          {uploadError && (
            <p className="text-xs text-rose-700 font-medium">{uploadError}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setUploadOpen(false);
                resetUploadForm();
              }}
              className="px-4 py-2 rounded-lg border border-[#E8E2EE] text-xs font-semibold text-[#290044] hover:bg-[#FAF8FC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={baking}
              className="px-4 py-2 rounded-lg bg-[#500071] text-white text-xs font-semibold hover:bg-[#8A2A78] disabled:opacity-70"
            >
              {baking ? 'Fitting image to screen…' : 'Add to Media Library'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        isOpen={Boolean(previewAsset)}
        onClose={() => setPreviewAsset(null)}
        title={previewAsset?.title || 'Media Preview'}
        subtitle={previewAsset ? `${previewAsset.fileName} · ${previewAsset.dimensions}` : ''}
        size="lg"
      >
        {previewAsset && (
          <div className="space-y-4">
            <div
              className={
                (previewAsset.aspectRatio ||
                  (previewAsset.dimensions?.includes('1080 × 1920') ? '9:16' : '16:9')) === '9:16'
                  ? 'max-w-[260px] mx-auto'
                  : ''
              }
            >
              <MediaThumbnail
                src={previewAsset.thumbnailUrl}
                alt={previewAsset.title}
                type={previewAsset.type}
                durationSeconds={previewAsset.durationSeconds}
                aspectRatio={
                  previewAsset.aspectRatio ||
                  (previewAsset.dimensions?.includes('1080 × 1920') ? '9:16' : '16:9')
                }
                accentTone={previewAsset.accentTone}
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-[#FAF8FC] border border-[#E8E2EE] text-xs">
              <div>
                <p className="text-[#645573]">Category</p>
                <p className="font-semibold text-[#290044] mt-0.5">{previewAsset.category}</p>
              </div>
              <div>
                <p className="text-[#645573]">File Size</p>
                <p className="font-mono font-semibold text-[#290044] mt-0.5">
                  {previewAsset.fileSize}
                </p>
              </div>
              <div>
                <p className="text-[#645573]">Upload Date</p>
                <p className="font-mono font-semibold text-[#290044] mt-0.5">
                  {previewAsset.uploadDate}
                </p>
              </div>
              <div>
                <p className="text-[#645573]">Uploaded By</p>
                <p className="font-semibold text-[#290044] mt-0.5">{previewAsset.uploadedBy}</p>
              </div>
            </div>
            {previewAsset.description && (
              <p className="text-xs text-[#645573] leading-relaxed">{previewAsset.description}</p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F1ECF6]">
              <button
                type="button"
                onClick={() => setConfirmDeleteAsset(previewAsset)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete media
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewAsset;
                    setPreviewAsset(null);
                    openEditModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8E2EE] text-xs font-semibold text-[#290044] hover:bg-[#FAF8FC]"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#500071]" />
                  Edit details
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaylistTargetAsset(previewAsset);
                    setSelectedPlaylistId(playlists[0]?.id || '');
                    setPreviewAsset(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#500071] text-white text-xs font-semibold hover:bg-[#8A2A78]"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  Add to playlist
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Details Modal */}
      <Modal
        isOpen={Boolean(editAsset)}
        onClose={() => setEditAsset(null)}
        title="Edit Media Details"
        subtitle={editAsset?.fileName}
        size="md"
      >
        <form onSubmit={handleEditSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#290044] mb-1">
              Display Title
            </label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#290044] mb-1">Category</label>
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as MediaCategory)}
              className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
            >
              {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#290044] mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditAsset(null)}
              className="px-4 py-2 rounded-lg border border-[#E8E2EE] text-xs font-semibold text-[#290044]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#500071] text-white text-xs font-semibold hover:bg-[#8A2A78]"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Add to Playlist Modal */}
      <Modal
        isOpen={Boolean(playlistTargetAsset)}
        onClose={() => setPlaylistTargetAsset(null)}
        title="Add Asset to Playlist"
        subtitle={playlistTargetAsset?.title}
        size="sm"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#290044] mb-1.5">
              Select Target Playlist
            </label>
            <select
              value={selectedPlaylistId}
              onChange={(e) => setSelectedPlaylistId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
            >
              {playlists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} ({pl.items.length} items)
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setPlaylistTargetAsset(null)}
              className="px-4 py-2 rounded-lg border border-[#E8E2EE] text-xs font-semibold text-[#290044]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (playlistTargetAsset && selectedPlaylistId) {
                  onAddToPlaylist(selectedPlaylistId, playlistTargetAsset.id);
                  setPlaylistTargetAsset(null);
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#500071] text-white text-xs font-semibold hover:bg-[#8A2A78]"
            >
              Append to Playlist
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmDeleteAsset)}
        onClose={() => setConfirmDeleteAsset(null)}
        title="Delete Media Asset"
        subtitle={confirmDeleteAsset?.fileName}
        size="sm"
      >
        {confirmDeleteAsset && (
          <div className="space-y-4">
            <p className="text-xs text-[#645573] leading-relaxed">
              Are you sure you want to remove{' '}
              <span className="font-semibold text-[#290044]">
                “{confirmDeleteAsset.title}”
              </span>{' '}
              from the Media Library?
            </p>

            {(() => {
              const affectedPlaylists = playlists.filter((pl) =>
                pl.items.some((item) => item.mediaId === confirmDeleteAsset.id)
              );
              if (affectedPlaylists.length === 0) return null;
              return (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">
                    Currently used in {affectedPlaylists.length} playlist
                    {affectedPlaylists.length > 1 ? 's' : ''}:
                  </p>
                  <p className="text-amber-800">
                    {affectedPlaylists.map((pl) => pl.name).join(', ')}. Deleting this
                    asset will also remove it from those playlists.
                  </p>
                </div>
              );
            })()}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteAsset(null)}
                className="px-4 py-2 rounded-lg border border-[#E8E2EE] text-xs font-semibold text-[#290044] hover:bg-[#FAF8FC]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const idToDelete = confirmDeleteAsset.id;
                  onDeleteMedia(idToDelete);
                  setConfirmDeleteAsset(null);
                  if (previewAsset?.id === idToDelete) {
                    setPreviewAsset(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete media
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Heart,
  Play,
  X,
} from 'lucide-react';
import { VkFeedResponse, VkPostItem } from '../types/store';
import { ResilientImage } from './ResilientImage';

interface VkFeedSectionProps {
  feed: VkFeedResponse | null;
}

function formatVkDate(unixSeconds: number): string {
  const dt = new Date(unixSeconds * 1000);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

function formatCompactCount(value?: number): string {
  if (typeof value !== 'number' || value <= 0) return '';
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1).replace('.0', '').replace('.', ',')}К`;
  }
  return String(value);
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function VkFeedSection({ feed }: VkFeedSectionProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activePost, setActivePost] = useState<VkPostItem | null>(null);
  const [modalPhotoIdx, setModalPhotoIdx] = useState(0);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(true);

  const posts = useMemo(() => feed?.posts || [], [feed]);

  const updateScrollButtons = () => {
    const el = trackRef.current;
    if (!el) return;
    setCanScrollPrev(el.scrollLeft > 8);
    setCanScrollNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  };

  useEffect(() => {
    updateScrollButtons();
    const handleResize = () => updateScrollButtons();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [posts.length]);

  useEffect(() => {
    if (!activePost) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePost(null);
      } else if (e.key === 'ArrowRight' && activePost.photos.length > 1) {
        setModalPhotoIdx((prev) => (prev + 1) % activePost.photos.length);
      } else if (e.key === 'ArrowLeft' && activePost.photos.length > 1) {
        setModalPhotoIdx(
          (prev) => (prev - 1 + activePost.photos.length) % activePost.photos.length,
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activePost]);

  if (!feed || !feed.enabled || posts.length === 0) {
    return null;
  }

  const scrollByCard = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const openPostModal = (post: VkPostItem) => {
    setModalPhotoIdx(0);
    setActivePost(post);
  };

  const safeGroupUrl = isSafeHttpsUrl(feed.groupUrl)
    ? feed.groupUrl
    : 'https://vk.com/piknik_knd';

  const modalMedia = activePost
    ? activePost.photos.length > 0
      ? activePost.photos
      : activePost.videoPreview
        ? [activePost.videoPreview]
        : []
    : [];
  const safeModalIdx =
    modalMedia.length > 0 ? modalPhotoIdx % modalMedia.length : 0;

  return (
    <section
      id="vk-news"
      className="bg-[#111212] text-white py-14 lg:py-20 border-t border-white/10"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header bar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-white/60 mb-2">
              <span className="font-semibold text-[#FACC15]">Сообщество ВКонтакте</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">@{feed.groupDomain}</span>
            </div>
            <h2
              className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-tight"
              style={{ textWrap: 'balance' }}
            >
              {feed.sectionTitle}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {posts.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollByCard(-1)}
                  disabled={!canScrollPrev}
                  aria-label="Предыдущие посты"
                  className="w-10 h-10 rounded-lg border border-white/15 bg-[#171918] flex items-center justify-center text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollByCard(1)}
                  disabled={!canScrollNext}
                  aria-label="Следующие посты"
                  className="w-10 h-10 rounded-lg border border-white/15 bg-[#171918] flex items-center justify-center text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <a
              href={safeGroupUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-lg border border-white/15 bg-[#171918] text-xs font-semibold text-[#FACC15] hover:border-[#FACC15]/60 hover:bg-[#FACC15] hover:text-[#0C0D0D] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Группа ВК</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Horizontal Post Slider */}
        <div
          ref={trackRef}
          onScroll={updateScrollButtons}
          className="flex gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {posts.map((post) => {
            const coverImage = post.photos[0] || post.videoPreview || '';
            const formattedDate = formatVkDate(post.date);
            const viewsText = formatCompactCount(post.viewsCount);
            const likesText = formatCompactCount(post.likesCount);

            return (
              <article
                key={post.id}
                className="w-[84%] sm:w-[calc(50%-10px)] lg:w-[calc((100%-40px)/3)] shrink-0 snap-start rounded-2xl bg-[#171918] border border-white/10 hover:border-[#FACC15]/45 transition-all duration-200 flex flex-col overflow-hidden group"
              >
                <button
                  type="button"
                  onClick={() => openPostModal(post)}
                  className="text-left flex flex-col flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
                >
                  {/* 4:3 Media or Typographic Card */}
                  <div className="relative aspect-[4/3] w-full bg-[#121313] overflow-hidden border-b border-white/10">
                    {coverImage ? (
                      <>
                        <ResilientImage
                          src={coverImage}
                          alt={post.text.slice(0, 90) || feed.groupName}
                          fallbackLabel={feed.groupName}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none"
                        />
                        {(post.photos.length > 1 || post.hasVideo) && (
                          <div className="absolute bottom-2.5 right-3 flex items-center gap-2 text-[11px] font-medium text-white/90 tabular-nums">
                            {post.hasVideo && (
                              <span className="inline-flex items-center gap-1">
                                <Play className="w-3 h-3 text-[#FACC15]" />
                                <span>Видео</span>
                              </span>
                            )}
                            {post.photos.length > 1 && (
                              <span>{post.photos.length} фото</span>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="w-full h-full p-5 flex flex-col justify-between bg-gradient-to-br from-[#1C1E1D] to-[#121313]">
                        <div className="text-xs font-semibold text-[#FACC15]">
                          {feed.groupName}
                        </div>
                        <p className="text-sm text-white/85 leading-relaxed line-clamp-5 whitespace-pre-line">
                          {post.text}
                        </p>
                        <div className="text-[11px] text-white/45">{formattedDate}</div>
                      </div>
                    )}
                  </div>

                  {/* Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4 w-full">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-white/55 tabular-nums">
                        <span>{formattedDate}</span>
                        {post.isPinned && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#FACC15] font-medium">Закреплено</span>
                          </>
                        )}
                      </div>

                      <p className="text-sm text-white/85 leading-relaxed line-clamp-4 whitespace-pre-line">
                        {post.text || 'Публикация в группе «ПИКНИК» ВКонтакте'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3 w-full">
                      <div className="flex items-center gap-3 text-xs text-white/50 tabular-nums">
                        {likesText && (
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5" />
                            <span>{likesText}</span>
                          </span>
                        )}
                        {viewsText && (
                          <span className="inline-flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5" />
                            <span>{viewsText}</span>
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-[#FACC15] group-hover:underline underline-offset-4 whitespace-nowrap">
                        Читать полностью
                      </span>
                    </div>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      </div>

      {/* Full Post Modal with Photo Slides */}
      {activePost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vk-post-modal-title"
          onClick={() => setActivePost(null)}
        >
          <div
            className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 bg-[#0C0D0D] border-b border-white/10 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {feed.groupAvatar && (
                  <ResilientImage
                    src={feed.groupAvatar}
                    alt={feed.groupName}
                    className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <h3
                    id="vk-post-modal-title"
                    className="font-display text-sm sm:text-base font-semibold text-white truncate"
                  >
                    {feed.groupName}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-white/55 tabular-nums">
                    <span>{formatVkDate(activePost.date)}</span>
                    {activePost.isPinned && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#FACC15]">Закреплено</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivePost(null)}
                aria-label="Закрыть публикацию"
                className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {modalMedia.length > 0 && (
                <div className="space-y-2.5">
                  <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#0C0D0D] border border-white/10">
                    <ResilientImage
                      src={modalMedia[safeModalIdx]}
                      alt={activePost.text.slice(0, 100) || feed.groupName}
                      fallbackLabel={feed.groupName}
                      className="w-full h-full object-contain bg-[#0C0D0D]"
                    />

                    {modalMedia.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setModalPhotoIdx(
                              (prev) => (prev - 1 + modalMedia.length) % modalMedia.length,
                            )
                          }
                          aria-label="Предыдущее фото"
                          className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg bg-black/70 border border-white/20 text-white hover:text-[#FACC15] hover:border-[#FACC15]/60 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setModalPhotoIdx((prev) => (prev + 1) % modalMedia.length)
                          }
                          aria-label="Следующее фото"
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg bg-black/70 border border-white/20 text-white hover:text-[#FACC15] hover:border-[#FACC15]/60 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}
                  </div>

                  {modalMedia.length > 1 && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                        {modalMedia.map((url, idx) => (
                          <button
                            key={`${url}_${idx}`}
                            type="button"
                            onClick={() => setModalPhotoIdx(idx)}
                            aria-label={`Фото ${idx + 1}`}
                            className={`w-12 h-12 rounded-lg overflow-hidden border transition-all shrink-0 cursor-pointer ${
                              idx === safeModalIdx
                                ? 'border-[#FACC15] opacity-100'
                                : 'border-white/15 opacity-55 hover:opacity-90'
                            }`}
                          >
                            <ResilientImage
                              src={url}
                              alt={`Фото ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                      <span className="text-xs text-white/55 tabular-nums shrink-0">
                        {safeModalIdx + 1} / {modalMedia.length}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {activePost.text && (
                <div className="text-sm sm:text-[15px] text-white/90 leading-relaxed whitespace-pre-line break-words">
                  {activePost.text}
                </div>
              )}

              {activePost.hasVideo && (
                <div className="text-xs text-white/65 border-t border-white/10 pt-3">
                  В этой публикации прикреплено видео — посмотреть его можно на странице поста во ВКонтакте.
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-4 bg-[#0C0D0D] border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 text-xs text-white/55 tabular-nums">
                {typeof activePost.likesCount === 'number' && activePost.likesCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5" />
                    <span>{activePost.likesCount}</span>
                  </span>
                )}
                {typeof activePost.viewsCount === 'number' && activePost.viewsCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{activePost.viewsCount}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                {isSafeHttpsUrl(activePost.url) && (
                  <a
                    href={activePost.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors whitespace-nowrap"
                  >
                    <span>Открыть во ВКонтакте</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setActivePost(null)}
                  className="px-4 h-10 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/85 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
                >
                  Закрыть
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

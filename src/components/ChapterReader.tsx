import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Columns, Rows } from 'lucide-react';
import { localizeChapter, localizeManga } from '../i18n/catalogTranslations';
import { useI18n } from '../i18n/I18nContext';
import { ChapterItem, MangaItem } from '../types';
import { SafeImage } from './SafeImage';

interface ChapterReaderProps {
  manga: MangaItem;
  chapter: ChapterItem;
  allChapters: ChapterItem[];
  onClose: () => void;
  onSelectChapter: (chapter: ChapterItem) => void;
}

function WatermarkOverlay({ text }: { text: string }) {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute bottom-3 left-3 z-10 px-2.5 py-1 rounded-md bg-black/65 border border-white/15 text-[11px] font-display font-bold tracking-wider text-white/85"
      >
        {text}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-10 flex items-center justify-center opacity-[0.14]"
      >
        <span className="-rotate-12 font-display text-3xl sm:text-5xl font-extrabold tracking-widest text-white drop-shadow">
          {text}
        </span>
      </div>
    </>
  );
}

export function ChapterReader({
  manga: rawManga,
  chapter: rawChapter,
  allChapters,
  onClose,
  onSelectChapter,
}: ChapterReaderProps) {
  const { lang, isArabic, t, preferences } = useI18n();
  const manga = localizeManga(rawManga, lang);
  const chapter = localizeChapter(rawChapter, lang);
  const [readMode, setReadMode] = useState<'vertical' | 'single'>(preferences.defaultReadMode);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

  useEffect(() => {
    setReadMode(preferences.defaultReadMode);
  }, [preferences.defaultReadMode]);

  useEffect(() => {
    setCurrentPageIndex(0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [chapter.id]);

  const goToPage = (nextIndex: number) => {
    setCurrentPageIndex(nextIndex);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentIdx = allChapters.findIndex((c) => c.id === chapter.id);
  const prevChapter = currentIdx > 0 ? allChapters[currentIdx - 1] : null;
  const nextChapter =
    currentIdx >= 0 && currentIdx < allChapters.length - 1 ? allChapters[currentIdx + 1] : null;

  const pages = Array.isArray(chapter.pages) ? chapter.pages : [];
  const safePageIndex = Math.min(currentPageIndex, Math.max(0, pages.length - 1));
  const showWatermark = manga.watermarkEnabled !== false;
  const watermarkLabel = manga.watermarkText?.trim() || 'X-Manga';

  const toneClass =
    preferences.readerTone === 'comfort'
      ? 'brightness-90 sepia-[0.12]'
      : preferences.readerTone === 'contrast'
      ? 'contrast-110 saturate-105'
      : '';

  const BackIcon = isArabic ? ArrowRight : ArrowLeft;
  const PrevChIcon = isArabic ? ChevronRight : ChevronLeft;
  const NextChIcon = isArabic ? ChevronLeft : ChevronRight;

  return (
    <div className="min-h-screen bg-[#050507] text-zinc-100 pb-24 md:pb-12">
      {/* Reader Sticky Control Bar */}
      <div className="sticky top-16 z-30 bg-[#09090B]/95 backdrop-blur-md border-b border-zinc-800">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[38px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 cursor-pointer shrink-0"
            >
              <BackIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t.reader.workDetails}</span>
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-xs sm:text-base font-bold text-white truncate">
                {manga.title}
              </h1>
              <p className="text-[11px] sm:text-xs text-zinc-400 truncate">
                {t.detail.chapterLabel}{' '}
                <span className="font-mono-num">{chapter.number}</span> · {chapter.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setReadMode(readMode === 'vertical' ? 'single' : 'vertical')}
              title={readMode === 'vertical' ? t.reader.singlePage : t.reader.verticalScroll}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[38px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              {readMode === 'vertical' ? (
                <>
                  <Columns className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{t.reader.singlePage}</span>
                </>
              ) : (
                <>
                  <Rows className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{t.reader.verticalScroll}</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!prevChapter}
              onClick={() => prevChapter && onSelectChapter(prevChapter)}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[38px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 disabled:opacity-40 cursor-pointer"
            >
              <PrevChIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t.reader.prev}</span>
            </button>
            <button
              type="button"
              disabled={!nextChapter}
              onClick={() => nextChapter && onSelectChapter(nextChapter)}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[38px] rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
            >
              <span className="hidden sm:inline">{t.reader.next}</span>
              <NextChIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Pages Viewport with Automatic Watermark */}
      <div className={`max-w-3xl mx-auto px-2 sm:px-4 pt-5 ${toneClass}`}>
        {pages.length === 0 ? (
          <div className="bg-[#121216] border border-zinc-800 rounded-2xl p-10 text-center text-sm text-zinc-400">
            {t.reader.noPages}
          </div>
        ) : readMode === 'vertical' ? (
          <div className="space-y-3">
            {pages.map((pageUrl, idx) => (
              <div
                key={`${chapter.id}-v-${idx}`}
                className="relative bg-zinc-950 border border-zinc-900 rounded-lg overflow-hidden"
              >
                <SafeImage
                  src={pageUrl}
                  alt={`${manga.title} - ${t.detail.chapterLabel} ${chapter.number} ${t.reader.pageLabel} ${idx + 1}`}
                  fallbackTitle={`${t.reader.pageLabel} ${idx + 1}`}
                  className="w-full h-auto block"
                />
                {preferences.showPageNumbers && (
                  <span className="pointer-events-none select-none absolute top-3 right-3 z-10 px-2 py-0.5 rounded bg-black/70 border border-white/15 font-mono-num text-[11px] font-bold text-zinc-200">
                    {idx + 1} / {pages.length}
                  </span>
                )}
                {showWatermark && <WatermarkOverlay text={watermarkLabel} />}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden">
              <SafeImage
                key={`${chapter.id}-s-${safePageIndex}`}
                src={pages[safePageIndex]}
                alt={`${manga.title} - ${t.detail.chapterLabel} ${chapter.number} ${t.reader.pageLabel} ${safePageIndex + 1}`}
                fallbackTitle={`${t.reader.pageLabel} ${safePageIndex + 1}`}
                className="w-full h-auto block"
              />
              {preferences.showPageNumbers && (
                <span className="pointer-events-none select-none absolute top-3 right-3 z-10 px-2 py-0.5 rounded bg-black/70 border border-white/15 font-mono-num text-[11px] font-bold text-zinc-200">
                  {safePageIndex + 1} / {pages.length}
                </span>
              )}
              {showWatermark && <WatermarkOverlay text={watermarkLabel} />}
            </div>

            <div className="flex items-center justify-between gap-4 bg-[#121216] border border-zinc-800 rounded-xl p-3">
              <button
                type="button"
                disabled={safePageIndex <= 0}
                onClick={() => goToPage(Math.max(0, safePageIndex - 1))}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-zinc-900 hover:bg-zinc-800 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                {t.reader.prevPage}
              </button>
              <span className="font-mono-num text-xs text-zinc-300">
                {safePageIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                disabled={safePageIndex >= pages.length - 1}
                onClick={() => goToPage(Math.min(pages.length - 1, safePageIndex + 1))}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                {t.reader.nextPage}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

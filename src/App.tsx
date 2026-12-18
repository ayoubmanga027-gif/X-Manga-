import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Award,
  Bookmark,
  BookOpen,
  BookmarkX,
  FileText,
  LogIn,
  LogOut,
  Search,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { AdButtonsBar } from './components/AdButtonsBar';
import { AdminDashboard } from './components/AdminDashboard';
import { ChapterReader } from './components/ChapterReader';
import { MangaCard } from './components/MangaCard';
import { MangaDetailView } from './components/MangaDetailView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ActiveTab, Navbar } from './components/Navbar';
import { SafeImage } from './components/SafeImage';
import { SideControlDrawer } from './components/SideControlDrawer';
import { TermsView } from './components/TermsView';
import {
  BUNDLED_ARTWORK,
  DEFAULT_AD_SETTINGS,
  DEFAULT_BUTTON_SETTINGS,
  INITIAL_CHAPTERS,
  INITIAL_MANGAS,
} from './data/seedCatalog';
import { auth, db, googleProvider, OperationType, reportFirestoreError } from './firebase';
import { localizeManga } from './i18n/catalogTranslations';
import { useI18n } from './i18n/I18nContext';
import {
  AdSettings,
  BookmarkItem,
  ButtonSettings,
  ChapterItem,
  MangaItem,
  MangaLike,
  MangaRating,
  ReactionType,
  UserProfile,
} from './types';
import {
  normalizeAdSettings,
  normalizeButtonSettings,
  normalizeChapter,
  normalizeManga,
  normalizeUserProfile,
} from './utils/normalize';
import {
  ADMIN_ROOT_EMAIL,
  BLUEPRINT_LIMITS,
  clampText,
  isOptionalSafeExternalUrl,
} from './utils/security';

export default function App() {
  const { lang, isArabic, t, translateGenre } = useI18n();
  const langRef = useRef(lang);
  langRef.current = lang;
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sideDrawerOpen, setSideDrawerOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [mangas, setMangas] = useState<MangaItem[]>([]);
  const [mangasLoading, setMangasLoading] = useState(true);
  const [isSeedPreview, setIsSeedPreview] = useState(false);
  const [adSettings, setAdSettings] = useState<AdSettings>(DEFAULT_AD_SETTINGS);
  const [buttonSettings, setButtonSettings] = useState<ButtonSettings>(DEFAULT_BUTTON_SETTINGS);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('الكل');

  const [selectedManga, setSelectedManga] = useState<MangaItem | null>(null);
  const [focusComments, setFocusComments] = useState(false);
  const [readingState, setReadingState] = useState<{
    manga: MangaItem;
    chapter: ChapterItem;
    allChapters: ChapterItem[];
  } | null>(null);

  const [userReactions, setUserReactions] = useState<Record<string, ReactionType>>({});
  const [userRatings, setUserRatings] = useState<Record<string, number>>({});
  const [bookmarkedIds, setBookmarkedIds] = useState<Record<string, boolean>>({});
  const viewedChaptersRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Admin Dashboard restricted exclusively to root owner email ayoubmanga027@gmail.com
  const isAdmin = useMemo(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !firebaseUser.email) return false;
    return firebaseUser.email.toLowerCase() === ADMIN_ROOT_EMAIL.toLowerCase();
  }, [firebaseUser]);

  // Complete Google Sign-In redirect flow if popup fell back to redirect
  useEffect(() => {
    void getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          showToast(
            langRef.current === 'ar'
              ? 'تم تسجيل الدخول بحساب Google بنجاح.'
              : 'Signed in with Google.'
          );
        }
      })
      .catch((err) => {
        console.error('Google redirect result error:', err);
      });
  }, [showToast]);

  // 1. Auth readiness gate & profile synchronization
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setBookmarkedIds({});
        setUserReactions({});
        setUserRatings({});
        setAuthReady(true);
        return;
      }

      const userPath = `users/${user.uid}`;
      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const isRootAdmin =
          Boolean(user.emailVerified) &&
          (user.email || '').trim().toLowerCase() === ADMIN_ROOT_EMAIL.toLowerCase();

        if (snap.exists()) {
          const normalized = normalizeUserProfile(
            user.uid,
            snap.data() as Record<string, unknown>
          );
          if (!isRootAdmin && normalized.role === 'admin') {
            normalized.role = 'reader';
          }
          if (isRootAdmin && (normalized.role !== 'admin' || normalized.status !== 'active')) {
            try {
              await updateDoc(userRef, {
                role: 'admin',
                status: 'active',
                updatedAt: serverTimestamp(),
              });
              normalized.role = 'admin';
              normalized.status = 'active';
            } catch {
              // Root admin still recognized via email claim
            }
          }
          setUserProfile(normalized);
        } else {
          const safePhoto = isOptionalSafeExternalUrl(user.photoURL || '')
            ? user.photoURL || ''
            : '';
          const newProfile: UserProfile = {
            uid: user.uid,
            displayName:
              clampText(
                user.displayName || user.email?.split('@')[0] || 'قارئ',
                BLUEPRINT_LIMITS.displayNameMax
              ) || 'قارئ',
            email: user.email || '',
            photoUrl: safePhoto,
            role: isRootAdmin ? 'admin' : 'reader',
            status: 'active',
          };
          if (user.emailVerified) {
            await setDoc(userRef, {
              ...newProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          setUserProfile(newProfile);
        }
      } catch (err) {
        const readable = reportFirestoreError(err, OperationType.WRITE, userPath, langRef.current);
        showToast(readable);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [showToast]);

  // 2. Load manga catalog & global settings (ads + buttons)
  const fetchMangas = useCallback(async () => {
    setMangasLoading(true);
    try {
      const q = query(collection(db, 'mangas'), orderBy('createdAt', 'desc'), limit(40));
      const snap = await getDocs(q);
      if (snap.empty) {
        setIsSeedPreview(true);
        setMangas(INITIAL_MANGAS.map((m) => ({ ...m })));
      } else {
        setIsSeedPreview(false);
        setMangas(
          snap.docs.map((d) => normalizeManga(d.id, d.data() as Record<string, unknown>))
        );
      }
    } catch (err) {
      const readable = reportFirestoreError(err, OperationType.LIST, 'mangas', langRef.current);
      showToast(readable);
    } finally {
      setMangasLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchMangas();
    async function loadSettings() {
      try {
        const [adsSnap, btnsSnap] = await Promise.all([
          getDoc(doc(db, 'settings', 'ads')),
          getDoc(doc(db, 'settings', 'buttons')),
        ]);
        if (adsSnap.exists()) {
          setAdSettings(normalizeAdSettings(adsSnap.data() as Record<string, unknown>));
        }
        if (btnsSnap.exists()) {
          setButtonSettings(normalizeButtonSettings(btnsSnap.data() as Record<string, unknown>));
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.GET, 'settings', langRef.current);
      }
    }
    void loadSettings();
  }, [fetchMangas]);

  // 3. Load signed-in user's bookmarks, reactions, and 5-star ratings
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;

    async function loadUserBookmarks() {
      try {
        const bmSnap = await getDocs(
          query(collection(db, 'users', uid, 'bookmarks'), limit(50))
        );
        const bmMap: Record<string, boolean> = {};
        bmSnap.docs.forEach((d) => {
          const item = d.data() as BookmarkItem;
          if (item?.mangaId) {
            bmMap[item.mangaId] = true;
          }
        });
        setBookmarkedIds(bmMap);
      } catch (err) {
        reportFirestoreError(err, OperationType.LIST, `users/${uid}/bookmarks`);
      }
    }
    void loadUserBookmarks();
  }, [authReady, firebaseUser]);

  useEffect(() => {
    if (!authReady || !firebaseUser || isSeedPreview || mangas.length === 0) return;
    const uid = firebaseUser.uid;
    let active = true;

    async function loadUserInteractions() {
      const reactMap: Record<string, ReactionType> = {};
      const rateMap: Record<string, number> = {};
      const chunkSize = 12;

      for (let i = 0; i < mangas.length; i += chunkSize) {
        if (!active) return;
        const slice = mangas.slice(i, i + chunkSize);
        const results = await Promise.all(
          slice.map(async (m) => {
            try {
              const [likeSnap, rateSnap] = await Promise.all([
                getDoc(doc(db, 'mangas', m.id, 'likes', uid)),
                getDoc(doc(db, 'mangas', m.id, 'ratings', uid)),
              ]);
              return {
                mangaId: m.id,
                reaction: likeSnap.exists() ? (likeSnap.data() as MangaLike).reaction : null,
                rating: rateSnap.exists() ? (rateSnap.data() as MangaRating).rating : null,
              };
            } catch {
              return null;
            }
          })
        );
        results.forEach((r) => {
          if (!r) return;
          if (r.reaction) reactMap[r.mangaId] = r.reaction;
          if (r.rating) rateMap[r.mangaId] = r.rating;
        });
      }

      if (active) {
        setUserReactions(reactMap);
        setUserRatings(rateMap);
      }
    }
    void loadUserInteractions();
    return () => {
      active = false;
    };
  }, [authReady, firebaseUser, isSeedPreview, mangas]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast(isArabic ? 'تم تسجيل الدخول بحساب Google بنجاح.' : 'Signed in with Google.');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          console.error('Google redirect fallback failed:', redirectErr);
        }
      }
      console.error('Sign-in failed:', err);
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast(isArabic ? 'تم إغلاق نافذة تسجيل الدخول.' : 'Sign-in popup was closed.');
      } else if (code === 'auth/unauthorized-domain') {
        showToast(
          isArabic
            ? 'نطاق الموقع غير مضاف في إعدادات المصادقة المسموح بها بـ Firebase.'
            : 'Domain is not authorized in Firebase Authentication settings.'
        );
      } else if (code === 'auth/network-request-failed') {
        showToast(
          isArabic
            ? 'فشل الاتصال بالشبكة أثناء تسجيل الدخول بجوجل.'
            : 'Network error during Google sign-in.'
        );
      } else {
        showToast(
          isArabic
            ? 'تعذر إكمال تسجيل الدخول بحساب Google. يرجى المحاولة مجدداً.'
            : 'Could not complete Google sign-in. Please try again.'
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOut(auth);
      if (activeTab === 'admin') setActiveTab('home');
      showToast(isArabic ? 'تم تسجيل الخروج.' : 'Signed out.');
    } catch (err) {
      console.error('Sign-out failed:', err);
      showToast(isArabic ? 'تعذر تسجيل الخروج حالياً.' : 'Could not sign out right now.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleReact = async (manga: MangaItem, reaction: ReactionType) => {
    if (!firebaseUser || !userProfile) {
      showToast(
        isArabic
          ? 'سجّل الدخول بحساب Google للتفاعل مع الأعمال.'
          : 'Sign in with Google to react to series.'
      );
      return;
    }
    if (userProfile.status === 'banned') {
      showToast(
        isArabic ? 'حسابك محظور حالياً من التفاعل.' : 'Your account is currently restricted.'
      );
      return;
    }
    if (isSeedPreview) {
      showToast(
        isArabic
          ? 'هذه معاينة أولية؛ يجب تهيئة المكتبة من لوحة التحكم أولاً.'
          : 'Seed preview active; publish the initial catalog from the Owner Dashboard first.'
      );
      return;
    }

    const uid = firebaseUser.uid;
    const current = userReactions[manga.id] || null;
    const likeRef = doc(db, 'mangas', manga.id, 'likes', uid);
    const mangaRef = doc(db, 'mangas', manga.id);

    try {
      if (current === reaction) {
        if (manga.likesCount > 0) {
          const batch = writeBatch(db);
          batch.delete(likeRef);
          batch.update(mangaRef, { likesCount: increment(-1) });
          await batch.commit();
        } else {
          await deleteDoc(likeRef);
        }

        setUserReactions((prev) => {
          const next = { ...prev };
          delete next[manga.id];
          return next;
        });
        setMangas((prev) =>
          prev.map((m) =>
            m.id === manga.id ? { ...m, likesCount: Math.max(0, m.likesCount - 1) } : m
          )
        );
      } else if (current) {
        await updateDoc(likeRef, { reaction });
        setUserReactions((prev) => ({ ...prev, [manga.id]: reaction }));
      } else {
        const batch = writeBatch(db);
        batch.set(likeRef, {
          userId: uid,
          mangaId: manga.id,
          reaction,
          createdAt: serverTimestamp(),
        });
        batch.update(mangaRef, { likesCount: increment(1) });
        await batch.commit();

        setUserReactions((prev) => ({ ...prev, [manga.id]: reaction }));
        setMangas((prev) =>
          prev.map((m) => (m.id === manga.id ? { ...m, likesCount: m.likesCount + 1 } : m))
        );
      }
    } catch (err) {
      const readable = reportFirestoreError(
        err,
        OperationType.WRITE,
        `mangas/${manga.id}/likes/${uid}`,
        lang
      );
      showToast(readable);
    }
  };

  const handleRate = async (manga: MangaItem, stars: number) => {
    if (!firebaseUser || !userProfile) {
      showToast(
        isArabic
          ? 'سجّل الدخول بحساب Google لتقييم المانغا.'
          : 'Sign in with Google to rate this manga.'
      );
      await handleSignIn();
      return;
    }
    if (userProfile.status === 'banned') {
      showToast(
        isArabic ? 'حسابك محظور حالياً من التقييم.' : 'Your account is restricted from rating.'
      );
      return;
    }
    if (!manga.allowRatings) {
      showToast(isArabic ? 'التقييم معطل لهذا العمل.' : 'Ratings are disabled for this series.');
      return;
    }
    if (isSeedPreview) {
      showToast(
        isArabic
          ? 'هذه معاينة أولية؛ يجب تهيئة المكتبة من لوحة التحكم أولاً.'
          : 'Seed preview active; publish the initial catalog from the Owner Dashboard first.'
      );
      return;
    }

    const cleanStars = Math.min(5, Math.max(1, Math.trunc(stars)));
    const uid = firebaseUser.uid;
    const prevRating = userRatings[manga.id] ?? null;
    if (prevRating === cleanStars) return;

    const ratingRef = doc(db, 'mangas', manga.id, 'ratings', uid);
    const mangaRef = doc(db, 'mangas', manga.id);

    try {
      const batch = writeBatch(db);
      if (prevRating === null) {
        batch.set(ratingRef, {
          userId: uid,
          mangaId: manga.id,
          rating: cleanStars,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(mangaRef, {
          ratingSum: increment(cleanStars),
          ratingCount: increment(1),
        });
        await batch.commit();

        setUserRatings((p) => ({ ...p, [manga.id]: cleanStars }));
        const applyFirst = (m: MangaItem) => ({
          ...m,
          ratingSum: (m.ratingSum || 0) + cleanStars,
          ratingCount: (m.ratingCount || 0) + 1,
        });
        setMangas((prev) => prev.map((m) => (m.id === manga.id ? applyFirst(m) : m)));
        showToast(
          isArabic
            ? `تم تسجيل تقييمك (${cleanStars} نجوم) بنجاح.`
            : `Your ${cleanStars}-star rating has been saved.`
        );
      } else {
        const delta = cleanStars - prevRating;
        batch.update(ratingRef, {
          rating: cleanStars,
          updatedAt: serverTimestamp(),
        });
        batch.update(mangaRef, {
          ratingSum: increment(delta),
        });
        await batch.commit();

        setUserRatings((p) => ({ ...p, [manga.id]: cleanStars }));
        const applyUpdate = (m: MangaItem) => ({
          ...m,
          ratingSum: Math.max(0, (m.ratingSum || 0) + delta),
        });
        setMangas((prev) => prev.map((m) => (m.id === manga.id ? applyUpdate(m) : m)));
        showToast(
          isArabic
            ? `تم تحديث تقييمك إلى ${cleanStars} نجوم.`
            : `Updated your rating to ${cleanStars} stars.`
        );
      }
    } catch (err) {
      const readable = reportFirestoreError(
        err,
        OperationType.WRITE,
        `mangas/${manga.id}/ratings/${uid}`,
        lang
      );
      showToast(readable);
    }
  };

  const handleToggleBookmark = async (manga: MangaItem) => {
    if (!firebaseUser || !userProfile) {
      showToast(
        isArabic
          ? 'سجّل الدخول بحساب Google لحفظ المانغا في المفضلة.'
          : 'Sign in with Google to save favorites.'
      );
      return;
    }
    if (userProfile.status === 'banned') {
      showToast(
        isArabic ? 'حسابك محظور حالياً من الحفظ.' : 'Your account is restricted from saving.'
      );
      return;
    }
    if (isSeedPreview) {
      showToast(
        isArabic
          ? 'هذه معاينة أولية؛ يجب تهيئة المكتبة من لوحة التحكم أولاً.'
          : 'Seed preview active; publish the initial catalog from the Owner Dashboard first.'
      );
      return;
    }

    const uid = firebaseUser.uid;
    const bmRef = doc(db, 'users', uid, 'bookmarks', manga.id);
    const alreadySaved = Boolean(bookmarkedIds[manga.id]);

    try {
      if (alreadySaved) {
        await deleteDoc(bmRef);
        setBookmarkedIds((prev) => {
          const next = { ...prev };
          delete next[manga.id];
          return next;
        });
        showToast(isArabic ? 'تمت الإزالة من المفضلة.' : 'Removed from bookmarks.');
      } else {
        await setDoc(bmRef, {
          userId: uid,
          mangaId: manga.id,
          mangaTitle: clampText(manga.title, BLUEPRINT_LIMITS.titleMax),
          coverUrl: manga.coverUrl,
          createdAt: serverTimestamp(),
        });
        setBookmarkedIds((prev) => ({ ...prev, [manga.id]: true }));
        showToast(isArabic ? 'تم الحفظ في المفضلة.' : 'Saved to bookmarks.');
      }
    } catch (err) {
      const readable = reportFirestoreError(
        err,
        OperationType.WRITE,
        `users/${uid}/bookmarks/${manga.id}`,
        lang
      );
      showToast(readable);
    }
  };

  const handleOpenChapter = async (
    manga: MangaItem,
    chapter: ChapterItem,
    allChapters: ChapterItem[]
  ) => {
    setReadingState({ manga, chapter, allChapters });
    const viewKey = `${manga.id}:${chapter.id}`;
    if (
      !isSeedPreview &&
      firebaseUser?.emailVerified &&
      userProfile?.status === 'active' &&
      !viewedChaptersRef.current.has(viewKey)
    ) {
      viewedChaptersRef.current.add(viewKey);
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'mangas', manga.id), { viewsCount: increment(1) });
        batch.update(doc(db, 'mangas', manga.id, 'chapters', chapter.id), {
          viewsCount: increment(1),
        });
        await batch.commit();

        setMangas((prev) =>
          prev.map((m) => (m.id === manga.id ? { ...m, viewsCount: m.viewsCount + 1 } : m))
        );
        setReadingState((prev) => {
          if (!prev || prev.manga.id !== manga.id) return prev;
          return {
            ...prev,
            manga: { ...prev.manga, viewsCount: prev.manga.viewsCount + 1 },
            chapter:
              prev.chapter.id === chapter.id
                ? { ...prev.chapter, viewsCount: (prev.chapter.viewsCount || 0) + 1 }
                : prev.chapter,
            allChapters: prev.allChapters.map((c) =>
              c.id === chapter.id ? { ...c, viewsCount: (c.viewsCount || 0) + 1 } : c
            ),
          };
        });
      } catch {
        viewedChaptersRef.current.delete(viewKey);
      }
    }
  };

  const handleReadFirstChapter = async (manga: MangaItem) => {
    if (isSeedPreview) {
      const chs = INITIAL_CHAPTERS.filter((c) => c.mangaId === manga.id).map((c) => ({ ...c }));
      if (chs.length > 0) {
        void handleOpenChapter(manga, chs[0], chs);
      } else {
        setSelectedManga(manga);
      }
      return;
    }

    try {
      const snap = await getDocs(
        query(collection(db, 'mangas', manga.id, 'chapters'), orderBy('number', 'asc'), limit(50))
      );
      const chs = snap.docs.map((d) =>
        normalizeChapter(d.id, manga.id, d.data() as Record<string, unknown>)
      );
      if (chs.length > 0) {
        void handleOpenChapter(manga, chs[0], chs);
      } else {
        setSelectedManga(manga);
        setFocusComments(false);
      }
    } catch (err) {
      const readable = reportFirestoreError(err, OperationType.LIST, `mangas/${manga.id}/chapters`);
      showToast(readable);
    }
  };

  const genres = useMemo(() => {
    const set = new Set<string>(['الكل']);
    mangas.forEach((m) => {
      if (m.genre) set.add(m.genre);
    });
    return Array.from(set);
  }, [mangas]);

  const filteredMangas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mangas.filter((m) => {
      const matchGenre = selectedGenre === 'الكل' || m.genre === selectedGenre;
      const matchQuery =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.author.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q) ||
        (m.tags || []).some((t) => t.toLowerCase().includes(q));
      return matchGenre && matchQuery;
    });
  }, [mangas, searchQuery, selectedGenre]);

  const topRatedMangas = useMemo(() => {
    return [...mangas].sort((a, b) => {
      const avgA = a.ratingCount > 0 ? a.ratingSum / a.ratingCount : 0;
      const avgB = b.ratingCount > 0 ? b.ratingSum / b.ratingCount : 0;
      if (avgB !== avgA) return avgB - avgA;
      return (b.ratingCount || 0) - (a.ratingCount || 0);
    });
  }, [mangas]);

  const bookmarkedMangas = useMemo(
    () => mangas.filter((m) => bookmarkedIds[m.id]),
    [mangas, bookmarkedIds]
  );

  const featuredManga = useMemo(
    () => mangas.find((m) => m.featured) || mangas[0] || null,
    [mangas]
  );

  const displayFeaturedManga = useMemo(
    () => (featuredManga ? localizeManga(featuredManga, lang) : null),
    [featuredManga, lang]
  );

  const activeSelectedManga = useMemo(
    () =>
      selectedManga
        ? mangas.find((m) => m.id === selectedManga.id) || selectedManga
        : null,
    [selectedManga, mangas]
  );

  const selectTabAndReset = (tab: ActiveTab) => {
    setActiveTab(tab);
    setSelectedManga(null);
    setReadingState(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const heroReadLabel =
    !isArabic && buttonSettings.heroReadBtnLabel === 'ابدأ القراءة الآن'
      ? 'Start Reading'
      : buttonSettings.heroReadBtnLabel;
  const heroDetailsLabel =
    !isArabic && buttonSettings.heroDetailsBtnLabel === 'عرض التفاصيل'
      ? 'View Details'
      : buttonSettings.heroDetailsBtnLabel;

  return (
    <div className="min-h-screen flex flex-col bg-[#09090B] text-zinc-50 pb-20 md:pb-0">
      <Navbar
        activeTab={activeTab}
        onSelectTab={selectTabAndReset}
        userProfile={userProfile}
        isAdmin={isAdmin}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onOpenSideDrawer={() => setSideDrawerOpen(true)}
      />

      <SideControlDrawer
        open={sideDrawerOpen}
        onClose={() => setSideDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={selectTabAndReset}
        userProfile={userProfile}
        isAdmin={isAdmin}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onNotify={showToast}
      />

      {toast && (
        <div
          className={`fixed bottom-20 md:bottom-5 ${
            isArabic ? 'left-5' : 'right-5'
          } z-50 px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-100 text-xs font-semibold shadow-2xl`}
        >
          {toast}
        </div>
      )}

      <div className="flex-1">
        {readingState ? (
          <ChapterReader
            manga={readingState.manga}
            chapter={readingState.chapter}
            allChapters={readingState.allChapters}
            onClose={() => {
              setSelectedManga(readingState.manga);
              setReadingState(null);
            }}
            onSelectChapter={(ch) =>
              handleOpenChapter(readingState.manga, ch, readingState.allChapters)
            }
          />
        ) : activeSelectedManga ? (
          <MangaDetailView
            manga={activeSelectedManga}
            userProfile={userProfile}
            isAdmin={isAdmin}
            userReaction={userReactions[activeSelectedManga.id] || null}
            userRating={userRatings[activeSelectedManga.id] ?? null}
            isBookmarked={Boolean(bookmarkedIds[activeSelectedManga.id])}
            buttonSettings={buttonSettings}
            focusCommentsInitially={focusComments}
            isSeedPreview={isSeedPreview}
            onBack={() => {
              setSelectedManga(null);
              setFocusComments(false);
            }}
            onReadChapter={(ch, allCh) => handleOpenChapter(activeSelectedManga, ch, allCh)}
            onReact={handleReact}
            onRate={handleRate}
            onToggleBookmark={handleToggleBookmark}
            onSignInPrompt={handleSignIn}
          />
        ) : activeTab === 'admin' && isAdmin && userProfile ? (
          <AdminDashboard
            userProfile={userProfile}
            mangas={mangas}
            isSeedPreview={isSeedPreview}
            adSettings={adSettings}
            buttonSettings={buttonSettings}
            onRefreshMangas={fetchMangas}
            onAdSettingsSaved={(next) => setAdSettings(next)}
            onButtonSettingsSaved={(next) => setButtonSettings(next)}
          />
        ) : activeTab === 'terms' ? (
          <TermsView onBack={() => selectTabAndReset('home')} />
        ) : activeTab === 'topRated' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="border-b border-zinc-800 pb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Award className="w-6 h-6 text-amber-400" />
                <h1 className="font-display text-2xl font-extrabold text-white">
                  {t.catalog.topRatedTitle}
                </h1>
              </div>
              <span className="font-mono-num text-xs text-zinc-400">
                {topRatedMangas.length} {t.catalog.worksCount}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {topRatedMangas.map((m) => (
                <MangaCard
                  key={m.id}
                  manga={m}
                  userReaction={userReactions[m.id] || null}
                  isBookmarked={Boolean(bookmarkedIds[m.id])}
                  buttonSettings={buttonSettings}
                  onOpenDetail={(item, focus) => {
                    setSelectedManga(item);
                    setFocusComments(Boolean(focus));
                  }}
                  onReadFirst={handleReadFirstChapter}
                  onReact={handleReact}
                  onToggleBookmark={handleToggleBookmark}
                />
              ))}
            </div>
          </section>
        ) : activeTab === 'account' ? (
          <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="bg-[#121216] border border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-4 border-b border-zinc-800 pb-5">
                <div className="w-14 h-14 rounded-2xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
                  <UserIcon className="w-7 h-7" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-xl font-extrabold text-white truncate">
                    {userProfile ? userProfile.displayName : t.account.readerAccount}
                  </h1>
                  <p className="text-xs font-mono text-zinc-400 truncate mt-0.5">
                    {userProfile ? userProfile.email : t.account.notSignedIn}
                  </p>
                </div>
              </div>

              {!userProfile ? (
                <div className="space-y-4">
                  <p className="text-sm text-zinc-300 leading-relaxed">{t.account.signInBenefit}</p>
                  <button
                    type="button"
                    onClick={handleSignIn}
                    disabled={authLoading}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{authLoading ? t.nav.signingIn : t.account.signInGoogle}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => selectTabAndReset('bookmarks')}
                    className="flex items-center justify-between p-4 min-h-[52px] rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-sm font-semibold text-white cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Bookmark className="w-4 h-4 text-rose-400" />
                      <span>{t.account.savedBookmarks}</span>
                    </span>
                    <span className="font-mono-num text-xs text-zinc-400">
                      {bookmarkedMangas.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => selectTabAndReset('terms')}
                    className="flex items-center justify-between p-4 min-h-[52px] rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-sm font-semibold text-white cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 text-blue-400" />
                      <span>{t.account.appTerms}</span>
                    </span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => selectTabAndReset('admin')}
                      className="sm:col-span-2 flex items-center justify-between p-4 min-h-[52px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-sm font-bold text-amber-300 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldCheck className="w-5 h-5" />
                        <span>
                          {t.account.openAdmin} ({ADMIN_ROOT_EMAIL})
                        </span>
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="sm:col-span-2 flex items-center justify-center gap-2 p-3.5 min-h-[46px] rounded-xl bg-zinc-900 hover:bg-rose-600/20 border border-zinc-800 hover:border-rose-500/40 text-sm font-semibold text-zinc-300 hover:text-rose-300 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t.account.signOut}</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        ) : activeTab === 'bookmarks' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="border-b border-zinc-800 pb-4 flex items-center justify-between">
              <h1 className="font-display text-2xl font-extrabold text-white">
                {t.catalog.bookmarksTitle}
              </h1>
              <span className="font-mono-num text-xs text-zinc-400">
                {bookmarkedMangas.length} {t.catalog.worksCount}
              </span>
            </div>

            {!userProfile ? (
              <div className="bg-[#121216] border border-zinc-800 rounded-2xl p-10 text-center space-y-4">
                <p className="text-sm text-zinc-300">{t.catalog.bookmarksSignInPrompt}</p>
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-5 py-2.5 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer"
                >
                  {t.catalog.signInNow}
                </button>
              </div>
            ) : bookmarkedMangas.length === 0 ? (
              <div className="bg-[#121216] border border-zinc-800 rounded-2xl p-12 text-center space-y-3">
                <BookmarkX className="w-8 h-8 text-zinc-500 mx-auto" />
                <p className="text-sm text-zinc-400">{t.catalog.bookmarksEmpty}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {bookmarkedMangas.map((m) => (
                  <MangaCard
                    key={m.id}
                    manga={m}
                    userReaction={userReactions[m.id] || null}
                    isBookmarked
                    buttonSettings={buttonSettings}
                    onOpenDetail={(item, focus) => {
                      setSelectedManga(item);
                      setFocusComments(Boolean(focus));
                    }}
                    onReadFirst={handleReadFirstChapter}
                    onReact={handleReact}
                    onToggleBookmark={handleToggleBookmark}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <main className="space-y-10 pb-6">
            {/* Hero Spotlight on Home */}
            {activeTab === 'home' && featuredManga && displayFeaturedManga && (
              <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
                <div className="relative rounded-2xl overflow-hidden border border-zinc-800 bg-[#121216] min-h-[340px] sm:min-h-[420px] flex items-end">
                  <SafeImage
                    src={BUNDLED_ARTWORK.heroFeatured}
                    alt={displayFeaturedManga.title}
                    fallbackTitle={displayFeaturedManga.title}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/70 to-black/25" />

                  <div className="relative z-10 p-6 sm:p-10 max-w-2xl space-y-4">
                    <div className="flex items-center gap-2 text-xs text-zinc-300">
                      <span>{t.hero.featured}</span>
                      <span aria-hidden="true">·</span>
                      <span>{translateGenre(displayFeaturedManga.genre)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {displayFeaturedManga.viewsCount.toLocaleString('en-US')} {t.hero.views}
                      </span>
                    </div>

                    <h1
                      className="font-display text-3xl sm:text-5xl font-extrabold text-white leading-tight"
                      style={{ textWrap: 'balance' }}
                    >
                      {displayFeaturedManga.title}
                    </h1>

                    <p className="text-sm sm:text-base text-zinc-300 leading-relaxed line-clamp-2">
                      {displayFeaturedManga.synopsis}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => handleReadFirstChapter(featuredManga)}
                        className="inline-flex items-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>{heroReadLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedManga(featuredManga);
                          setFocusComments(false);
                        }}
                        className="inline-flex items-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <span>{heroDetailsLabel}</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('admin')}
                          className="inline-flex items-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-zinc-950/90 hover:bg-zinc-900 border border-amber-500/40 text-amber-300 text-sm font-semibold transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>{t.hero.adminPanel}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Catalog Toolbar & Grid */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {genres.map((g) => {
                    const active = selectedGenre === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setSelectedGenre(g)}
                        className={`px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#121216] border border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
                        }`}
                      >
                        {translateGenre(g)}
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full md:w-72 shrink-0">
                  <Search
                    className={`w-4 h-4 text-zinc-500 absolute ${
                      isArabic ? 'right-3.5' : 'left-3.5'
                    } top-1/2 -translate-y-1/2 pointer-events-none`}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.catalog.searchPlaceholder}
                    className={`w-full min-h-[42px] ${
                      isArabic ? 'pr-10 pl-4' : 'pl-10 pr-4'
                    } rounded-xl bg-[#121216] border border-zinc-800 focus:border-rose-500 focus:outline-none text-sm text-zinc-100 placeholder:text-zinc-500`}
                  />
                </div>
              </div>

              {mangasLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-[440px] rounded-2xl bg-[#121216] border border-zinc-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredMangas.length === 0 ? (
                <div className="bg-[#121216] border border-zinc-800 rounded-2xl p-12 text-center space-y-2">
                  <Sparkles className="w-7 h-7 text-zinc-500 mx-auto" />
                  <p className="text-sm text-zinc-400">{t.catalog.noResults}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  {filteredMangas.map((m) => (
                    <MangaCard
                      key={m.id}
                      manga={m}
                      userReaction={userReactions[m.id] || null}
                      isBookmarked={Boolean(bookmarkedIds[m.id])}
                      buttonSettings={buttonSettings}
                      onOpenDetail={(item, focus) => {
                        setSelectedManga(item);
                        setFocusComments(Boolean(focus));
                      }}
                      onReadFirst={handleReadFirstChapter}
                      onReact={handleReact}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  ))}
                </div>
              )}
            </section>
          </main>
        )}
      </div>

      {/* 4 Organized Ad Buttons Below Content */}
      <AdButtonsBar adSettings={adSettings} />

      <footer className="border-t border-zinc-900 py-6 px-4 text-center text-xs text-zinc-500 flex flex-wrap items-center justify-center gap-4">
        <span>{t.footer.tagline}</span>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => selectTabAndReset('terms')}
          className="text-zinc-400 hover:text-white underline-offset-4 hover:underline cursor-pointer"
        >
          {t.footer.terms}
        </button>
      </footer>

      {/* Blue Mobile Bottom Navigation Bar */}
      <MobileBottomNav activeTab={activeTab} onSelectTab={selectTabAndReset} />
    </div>
  );
}

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Clock,
  Globe,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  WifiOff,
  X,
} from 'lucide-react';
import {getMethodOptionById} from '../../../data/prayerCities';
import type {
  WorldCityEntry,
  WorldCountryEntry,
  WorldRegionGroup,
} from '../../../data/worldCountries';
import {
  MidadGeolocationError,
  listCachedLocationsForCountry,
  matchesNormalizedLocationQuery,
  requestCurrentPositionTwoStage,
  resolveGpsCoordinatesToLocation,
  resolveLocationInTimezoneNow,
  searchOpenMeteoLocations,
} from '../../../services/prayerLocationService';
import {
  applyMinuteOffsets,
  formatHHMMArabic12,
  getOrFetchPrayerMonth,
} from '../../../services/prayerService';
import type {PrayerSettings, SavedPrayerLocation} from '../../../types';
import {toArabicIndicDigits} from '../../../utils/bidi';

interface LocationPickerSheetProps {
  open: boolean;
  settings: PrayerSettings;
  onSaveLocation: (location: SavedPrayerLocation) => void;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

type WorldModule = typeof import('../../../data/worldCountries');

export const LocationPickerSheet: React.FC<LocationPickerSheetProps> = ({
  open,
  settings,
  onSaveLocation,
  onClose,
  onToast,
}) => {
  const [worldMod, setWorldMod] = useState<WorldModule | null>(null);

  // Top global search
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalRemoteResults, setGlobalRemoteResults] = useState<SavedPrayerLocation[]>([]);
  const [globalSearching, setGlobalSearching] = useState(false);
  const [globalOffline, setGlobalOffline] = useState(false);

  // GPS state
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsCanRefine, setGpsCanRefine] = useState(false);

  // Cascading manual selector: Country -> Region -> City
  const [countrySearch, setCountrySearch] = useState('');
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>(
    settings.location?.countryCode || 'EG'
  );
  const [countryCityQuery, setCountryCityQuery] = useState('');
  const [countryCachedItems, setCountryCachedItems] = useState<SavedPrayerLocation[]>([]);
  const [countryRemoteResults, setCountryRemoteResults] = useState<SavedPrayerLocation[]>([]);
  const [countrySearching, setCountrySearching] = useState(false);
  const [countryOfflineNote, setCountryOfflineNote] = useState(false);

  const [selectedRegionName, setSelectedRegionName] = useState<string>(
    settings.location?.regionNameAr || ''
  );
  const [draftLocation, setDraftLocation] = useState<SavedPrayerLocation | null>(
    settings.location
  );

  // Live preview sample Fajr & Maghrib in target city timezone
  const [sampleTimings, setSampleTimings] = useState<{
    fajr: string;
    maghrib: string;
    localClock: string;
  } | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  const globalAbortRef = useRef<AbortController | null>(null);
  const countryAbortRef = useRef<AbortController | null>(null);

  // Dynamically load worldwide country & region catalog only when sheet opens
  useEffect(() => {
    if (!open || worldMod) return;
    let active = true;
    void import('../../../data/worldCountries').then((mod) => {
      if (active) setWorldMod(mod);
    });
    return () => {
      active = false;
    };
  }, [open, worldMod]);

  // Reset transient state when opened
  useEffect(() => {
    if (!open) return;
    setGlobalQuery('');
    setGlobalRemoteResults([]);
    setCountrySearch('');
    setCountryCityQuery('');
    setGpsError(null);
    setSelectedCountryCode(settings.location?.countryCode || 'EG');
    setSelectedRegionName(settings.location?.regionNameAr || '');
    setDraftLocation(settings.location);
  }, [open, settings.location]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Load any previously cached cities for the selected country
  useEffect(() => {
    if (!open || !selectedCountryCode) return;
    let active = true;
    void listCachedLocationsForCountry(selectedCountryCode).then((items) => {
      if (active) setCountryCachedItems(items);
    });
    return () => {
      active = false;
    };
  }, [open, selectedCountryCode]);

  // Global Open-Meteo debounced search (350ms + AbortController)
  useEffect(() => {
    if (!open) return;
    const q = globalQuery.trim();
    if (globalAbortRef.current) globalAbortRef.current.abort();
    if (q.length < 2) {
      setGlobalRemoteResults([]);
      setGlobalSearching(false);
      setGlobalOffline(false);
      return;
    }

    const ctrl = new AbortController();
    globalAbortRef.current = ctrl;
    setGlobalSearching(true);

    const timer = window.setTimeout(() => {
      void searchOpenMeteoLocations({query: q, count: 15, signal: ctrl.signal})
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setGlobalRemoteResults(res.items);
          setGlobalOffline(res.offline);
          setGlobalSearching(false);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setGlobalSearching(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [globalQuery, open]);

  // Country-scoped Open-Meteo debounced search (350ms + AbortController)
  useEffect(() => {
    if (!open || !selectedCountryCode) return;
    const q = countryCityQuery.trim();
    if (countryAbortRef.current) countryAbortRef.current.abort();
    if (q.length < 2) {
      setCountryRemoteResults([]);
      setCountrySearching(false);
      setCountryOfflineNote(false);
      return;
    }

    const ctrl = new AbortController();
    countryAbortRef.current = ctrl;
    setCountrySearching(true);

    const timer = window.setTimeout(() => {
      void searchOpenMeteoLocations({
        query: q,
        countryCode: selectedCountryCode,
        count: 15,
        signal: ctrl.signal,
      })
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setCountryRemoteResults(res.items);
          setCountryOfflineNote(res.offline && res.items.length === 0);
          setCountrySearching(false);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setCountrySearching(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [countryCityQuery, open, selectedCountryCode]);

  // Fetch / compute live Fajr & Maghrib preview for draftLocation
  useEffect(() => {
    if (!open || !draftLocation) {
      setSampleTimings(null);
      return;
    }
    let active = true;
    const tzSnap = resolveLocationInTimezoneNow(draftLocation.timezone, new Date());
    const localClock = formatHHMMArabic12(
      `${String(tzSnap.hours).padStart(2, '0')}:${String(tzSnap.minutes).padStart(2, '0')}`
    );
    const previewMethodId = draftLocation.defaultMethodId || settings.methodId || 3;

    setSampleLoading(true);
    void getOrFetchPrayerMonth(
      draftLocation,
      tzSnap.year,
      tzSnap.month,
      previewMethodId,
      settings.asrSchool,
      false
    ).then(({record}) => {
      if (!active) return;
      const day = record?.days.find((d) => d.dateKey === tzSnap.dateKey) ?? record?.days[0];
      if (day) {
        const adj = applyMinuteOffsets(day.timings, settings.minuteOffsets);
        setSampleTimings({
          fajr: formatHHMMArabic12(adj.fajr),
          maghrib: formatHHMMArabic12(adj.maghrib),
          localClock,
        });
      } else {
        setSampleTimings({fajr: '--:--', maghrib: '--:--', localClock});
      }
      setSampleLoading(false);
    });

    return () => {
      active = false;
    };
  }, [draftLocation, open, settings.asrSchool, settings.methodId, settings.minuteOffsets]);

  const sortedCountries = useMemo(() => {
    if (!worldMod) return {arab: [] as WorldCountryEntry[], world: [] as WorldCountryEntry[]};
    const {arab, world} = worldMod.getSortedWorldCountries();
    const q = countrySearch.trim();
    if (!q) return {arab, world};
    return {
      arab: arab.filter((c) => matchesNormalizedLocationQuery([c.nameAr, c.nameEn, c.capitalAr, c.code], q)),
      world: world.filter((c) => matchesNormalizedLocationQuery([c.nameAr, c.nameEn, c.capitalAr, c.code], q)),
    };
  }, [countrySearch, worldMod]);

  const activeCountry: WorldCountryEntry | null = useMemo(() => {
    if (!worldMod) return null;
    return worldMod.WORLD_COUNTRY_BY_CODE[selectedCountryCode] ?? worldMod.WORLD_COUNTRIES[0] ?? null;
  }, [selectedCountryCode, worldMod]);

  const bundledRegionsForCountry: WorldRegionGroup[] = useMemo(() => {
    if (!worldMod || !activeCountry) return [];
    return worldMod.getBundledRegionsForCountry(activeCountry.code);
  }, [activeCountry, worldMod]);

  // Combined merged region groups (Bundled + Cached + Live country Open-Meteo results)
  const mergedRegions = useMemo(() => {
    if (!activeCountry || !worldMod) return [];
    const groups = new Map<string, SavedPrayerLocation[]>();

    for (const reg of bundledRegionsForCountry) {
      const locs = reg.cities.map((c: WorldCityEntry) =>
        worldMod.buildSavedLocationFromBundled(activeCountry, reg.regionNameAr, c, 'manual')
      );
      groups.set(reg.regionNameAr, locs);
    }

    const extraItems = [...countryRemoteResults, ...countryCachedItems];
    for (const item of extraItems) {
      if (item.countryCode !== activeCountry.code) continue;
      const groupName = item.regionNameAr || activeCountry.nameAr;
      const existing = groups.get(groupName) ?? [];
      if (!existing.some((e) => e.cityNameAr === item.cityNameAr)) {
        existing.push(item);
        groups.set(groupName, existing);
      }
    }

    const q = countryCityQuery.trim();
    const out: Array<{regionNameAr: string; cities: SavedPrayerLocation[]}> = [];
    for (const [regionNameAr, cities] of groups.entries()) {
      const matchingCities = !q
        ? cities
        : matchesNormalizedLocationQuery([regionNameAr], q)
          ? cities
          : cities.filter((c) =>
              matchesNormalizedLocationQuery([c.cityNameAr, c.cityEn, c.regionNameAr], q)
            );
      if (matchingCities.length > 0) {
        out.push({regionNameAr, cities: matchingCities});
      }
    }
    return out;
  }, [
    activeCountry,
    bundledRegionsForCountry,
    countryCachedItems,
    countryCityQuery,
    countryRemoteResults,
    worldMod,
  ]);

  const activeRegionGroup = useMemo(() => {
    if (mergedRegions.length === 0) return null;
    return (
      mergedRegions.find((g) => g.regionNameAr === selectedRegionName) ?? mergedRegions[0]
    );
  }, [mergedRegions, selectedRegionName]);

  // Global search combined local + remote results
  const combinedGlobalResults = useMemo(() => {
    const q = globalQuery.trim();
    if (!q) return [] as SavedPrayerLocation[];
    const seen = new Set<string>();
    const out: SavedPrayerLocation[] = [];

    const localAll = worldMod ? worldMod.getAllBundledLocations() : [];
    for (const item of localAll) {
      if (
        matchesNormalizedLocationQuery(
          [item.cityNameAr, item.regionNameAr, item.countryNameAr, item.cityEn, item.countryEn],
          q
        )
      ) {
        const key = `${item.countryCode}:${item.cityNameAr}:${item.regionNameAr}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push(item);
        }
      }
    }

    for (const item of globalRemoteResults) {
      const key = `${item.countryCode}:${item.cityNameAr}:${item.regionNameAr}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }

    return out.slice(0, 30);
  }, [globalQuery, globalRemoteResults, worldMod]);

  const handleSelectCountry = (country: WorldCountryEntry) => {
    setSelectedCountryCode(country.code);
    setCountryCityQuery('');
    setCountryRemoteResults([]);
    setCountryOfflineNote(false);
    if (!worldMod) return;
    const regs = worldMod.getBundledRegionsForCountry(country.code);
    const firstReg = regs[0];
    if (firstReg && firstReg.cities[0]) {
      setSelectedRegionName(firstReg.regionNameAr);
      setDraftLocation(
        worldMod.buildSavedLocationFromBundled(
          country,
          firstReg.regionNameAr,
          firstReg.cities[0],
          'manual'
        )
      );
    } else {
      setSelectedRegionName(country.capitalAr);
    }
  };

  const handleSelectRegion = (regionNameAr: string, cities: SavedPrayerLocation[]) => {
    setSelectedRegionName(regionNameAr);
    if (cities[0]) {
      setDraftLocation(cities[0]);
    }
  };

  const handleSelectDirectLocation = (loc: SavedPrayerLocation) => {
    setSelectedCountryCode(loc.countryCode);
    setSelectedRegionName(loc.regionNameAr);
    setDraftLocation(loc);
  };

  const handleGpsLocate = async (preferHighAccuracy = false) => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const pos = await requestCurrentPositionTwoStage(preferHighAccuracy);
      const mod = worldMod ?? (await import('../../../data/worldCountries'));
      if (!worldMod) setWorldMod(mod);
      const {location, reverseGeocoded} = await resolveGpsCoordinatesToLocation(
        pos.lat,
        pos.lng,
        mod.getAllBundledLocations()
      );
      setSelectedCountryCode(location.countryCode);
      setSelectedRegionName(location.regionNameAr);
      setDraftLocation(location);
      setGpsCanRefine(
        !preferHighAccuracy && pos.accuracyMeters !== null && pos.accuracyMeters > 2000
      );
      onToast?.(
        reverseGeocoded
          ? `تم تحديد موقعك: ${location.cityNameAr}، ${location.countryNameAr}`
          : 'تم التقاط إحداثياتك بدقة — راجع المعاينة واضغط حفظ'
      );
    } catch (err) {
      if (err instanceof MidadGeolocationError) {
        setGpsError(err.messageAr);
      } else {
        setGpsError('تعذّر تحديد الموقع حالياً — يمكنك اختيار دولتك ومدينتك يدوياً.');
      }
    } finally {
      setGpsLoading(false);
    }
  };

  if (!open) return null;

  const isGlobalSearchActive = globalQuery.trim().length > 0;
  const activeMethodLabel = draftLocation
    ? getMethodOptionById(draftLocation.defaultMethodId).labelAr
    : '';
  const hasBundledRegions =
    Boolean(worldMod && activeCountry && worldMod.BUNDLED_COUNTRY_REGIONS[activeCountry.code]?.length);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="اختيار الموقع الجغرافي لمواقيت الصلاة"
      dir="rtl"
      className="fixed inset-0 z-layer-modal flex items-end justify-center bg-black/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-hairline bg-sheet text-ink shadow-2xl sm:rounded-3xl">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <Globe className="h-4.5 w-4.5 text-accent shrink-0" strokeWidth={1.45} />
            <div>
              <h2 className="text-[16px] font-medium text-ink">اختيار الموقع الجغرافي</h2>
              <p className="text-[11px] text-ink-muted">
                جميع دول العالم والمحافظات والمدن — يعمل دون اتصال بعد الحفظ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-hairline text-ink-secondary hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* GPS + Global Direct Search */}
        <div className="space-y-3 border-b border-hairline bg-canvas/40 px-5 py-3.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleGpsLocate(false)}
            disabled={gpsLoading}
            className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--midad-accent)]/55 bg-accent-soft px-4 py-2.5 text-right transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              {gpsLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-accent shrink-0" strokeWidth={1.6} />
              ) : (
                <LocateFixed className="h-5 w-5 text-accent shrink-0" strokeWidth={1.5} />
              )}
              <div className="min-w-0">
                <span className="block text-[14px] font-medium text-accent">
                  {gpsLoading ? 'جارٍ تحديد موقعك...' : 'تحديد موقعي تلقائياً (GPS)'}
                </span>
                <span className="block text-[11px] text-ink-secondary truncate">
                  يستخدم إحداثيات جهازك لحساب المواقيت بدقة
                </span>
              </div>
            </div>
            {gpsCanRefine && !gpsLoading && (
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleGpsLocate(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleGpsLocate(true);
                  }
                }}
                className="shrink-0 rounded-full border border-[var(--midad-accent)] px-3 py-1.5 text-[11px] font-medium text-accent hover:bg-sheet"
              >
                تحسين الدقة
              </span>
            )}
          </button>

          {gpsError && (
            <p
              role="alert"
              className="rounded-xl border border-hairline bg-sheet px-3.5 py-2.5 text-[12px] leading-relaxed text-ink-secondary"
            >
              {gpsError}
            </p>
          )}

          {/* Global Direct Search Input (font-size >= 16px prevents mobile Safari zoom) */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              strokeWidth={1.45}
            />
            <input
              type="search"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="ابحث عن أي دولة أو محافظة أو مدينة في العالم..."
              aria-label="بحث عالمي عن مدينة أو دولة"
              className="min-h-[48px] w-full rounded-xl border border-hairline bg-sheet pl-10 pr-10 text-base text-ink placeholder:text-ink-muted focus:border-[var(--midad-accent)] focus:outline-none"
            />
            {globalSearching && (
              <Loader2
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-accent"
                strokeWidth={1.5}
              />
            )}
          </div>
        </div>

        {/* Scrollable Body: Either Global Results OR 3-Step Cascading Picker */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
          {!worldMod ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" strokeWidth={1.5} />
              <span>جارٍ تحضير قائمة دول العالم والمحافظات...</span>
            </div>
          ) : isGlobalSearchActive ? (
            <section aria-label="نتائج البحث العالمي" className="space-y-2">
              <div className="flex items-center justify-between text-[12px] text-ink-muted">
                <span>نتائج البحث العالمي</span>
                {globalOffline && (
                  <span className="inline-flex items-center gap-1">
                    <WifiOff className="h-3.5 w-3.5" strokeWidth={1.45} />
                    <span>دون اتصال — المدن المحفوظة</span>
                  </span>
                )}
              </div>

              {combinedGlobalResults.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-ink-muted">
                  {globalSearching
                    ? 'جارٍ البحث...'
                    : 'لم نجد نتائج مطابقة. جرّب الاسم بالعربية أو الإنجليزية أو اختر الدولة يدوياً.'}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {combinedGlobalResults.map((item) => {
                    const selected = draftLocation?.id === item.id;
                    return (
                      <button
                        key={`${item.id}-${item.lat}-${item.lng}`}
                        type="button"
                        onClick={() => handleSelectDirectLocation(item)}
                        className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-right transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                            : 'border-hairline bg-canvas/40 text-ink hover:border-hairline-strong'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium truncate">{item.cityNameAr}</p>
                          <p className="text-[12px] text-ink-secondary truncate">
                            {item.regionNameAr !== item.cityNameAr
                              ? `${item.regionNameAr} • ${item.countryNameAr}`
                              : item.countryNameAr}
                          </p>
                        </div>
                        {selected && <Check className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.7} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <div className="space-y-5">
              {/* Step 1: Country Selection */}
              <section aria-label="الخطوة الأولى: اختيار الدولة" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-ink-secondary">
                    ١. اختر الدولة ({toArabicIndicDigits(worldMod.WORLD_COUNTRIES.length)} دولة)
                  </span>
                  {activeCountry && (
                    <span className="text-[12px] font-medium text-accent">
                      {activeCountry.nameAr}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                    strokeWidth={1.45}
                  />
                  <input
                    type="search"
                    value={countrySearch}
                    onChange={(e) => setCountrySearch(e.target.value)}
                    placeholder="تصفية قائمة الدول (مصر، السعودية، اليابان، USA...)"
                    aria-label="تصفية قائمة الدول"
                    className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas/55 pl-4 pr-9 text-base text-ink placeholder:text-ink-muted focus:border-[var(--midad-accent)] focus:outline-none"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto rounded-xl border border-hairline bg-canvas/35 p-2 space-y-2">
                  {sortedCountries.arab.length > 0 && (
                    <div>
                      <p className="px-2 py-1 text-[11px] font-medium text-ink-muted">الدول العربية</p>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {sortedCountries.arab.map((c) => {
                          const active = selectedCountryCode === c.code;
                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => handleSelectCountry(c)}
                              className={`min-h-[48px] rounded-xl border px-3 py-1.5 text-right text-[13px] transition-colors cursor-pointer truncate ${
                                active
                                  ? 'border-[var(--midad-accent)] bg-accent-soft font-medium text-accent'
                                  : 'border-hairline bg-sheet text-ink hover:border-hairline-strong'
                              }`}
                            >
                              {c.nameAr}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {sortedCountries.world.length > 0 && (
                    <div>
                      <p className="px-2 py-1 text-[11px] font-medium text-ink-muted">جميع دول العالم</p>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {sortedCountries.world.map((c) => {
                          const active = selectedCountryCode === c.code;
                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => handleSelectCountry(c)}
                              className={`min-h-[48px] rounded-xl border px-3 py-1.5 text-right text-[13px] transition-colors cursor-pointer truncate ${
                                active
                                  ? 'border-[var(--midad-accent)] bg-accent-soft font-medium text-accent'
                                  : 'border-hairline bg-sheet text-ink hover:border-hairline-strong'
                              }`}
                            >
                              {c.nameAr}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {sortedCountries.arab.length === 0 && sortedCountries.world.length === 0 && (
                    <p className="py-4 text-center text-[12px] text-ink-muted">
                      لا توجد دولة مطابقة
                    </p>
                  )}
                </div>
              </section>

              {/* Step 2: Province / Governorate / State within selected Country */}
              {activeCountry && (
                <section aria-label="الخطوة الثانية: المحافظة أو الولاية" className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-ink-secondary">
                      ٢. المحافظة / الولاية / المدينة في {activeCountry.nameAr}
                    </span>
                    {countrySearching && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" strokeWidth={1.5} />
                    )}
                  </div>

                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                      strokeWidth={1.45}
                    />
                    <input
                      type="search"
                      value={countryCityQuery}
                      onChange={(e) => setCountryCityQuery(e.target.value)}
                      placeholder={`ابحث عن مدينة أو ولاية داخل ${activeCountry.nameAr}...`}
                      aria-label={`البحث داخل ${activeCountry.nameAr}`}
                      className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas/55 pl-4 pr-9 text-base text-ink placeholder:text-ink-muted focus:border-[var(--midad-accent)] focus:outline-none"
                    />
                  </div>

                  {!hasBundledRegions && (
                    <p className="text-[11px] leading-relaxed text-ink-muted">
                      {countryOfflineNote
                        ? 'البحث عن جميع مدن هذه الدولة يحتاج اتصالاً بالإنترنت — تم عرض العاصمة والمدن المحفوظة'
                        : 'اكتب اسم أي مدينة أو ولاية في مربع البحث أعلاه لجلبها بدقة من الدليل العالمي وحفظها للعمل دون اتصال.'}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {mergedRegions.map((reg) => {
                      const isActive = activeRegionGroup?.regionNameAr === reg.regionNameAr;
                      return (
                        <button
                          key={reg.regionNameAr}
                          type="button"
                          onClick={() => handleSelectRegion(reg.regionNameAr, reg.cities)}
                          className={`min-h-[48px] rounded-xl border px-3 py-1.5 text-right text-[13px] transition-colors cursor-pointer truncate ${
                            isActive
                              ? 'border-[var(--midad-accent)] bg-accent-soft font-medium text-accent'
                              : 'border-hairline bg-canvas/45 text-ink hover:border-hairline-strong'
                          }`}
                        >
                          {reg.regionNameAr}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Step 3: City / Center within selected Region */}
              {activeRegionGroup && activeRegionGroup.cities.length > 0 && (
                <section aria-label="الخطوة الثالثة: المدينة أو المركز" className="space-y-2">
                  <span className="block text-[12px] font-medium text-ink-secondary">
                    ٣. المدينة ({activeRegionGroup.regionNameAr})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {activeRegionGroup.cities.map((city) => {
                      const selected = draftLocation?.id === city.id;
                      return (
                        <button
                          key={city.id}
                          type="button"
                          onClick={() => setDraftLocation(city)}
                          className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border px-4 py-2 text-[13px] transition-colors cursor-pointer ${
                            selected
                              ? 'border-[var(--midad-accent)] bg-accent-soft font-medium text-accent'
                              : 'border-hairline bg-canvas/45 text-ink hover:border-hairline-strong'
                          }`}
                        >
                          <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          <span>{city.cityNameAr}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Sticky Live Preview & Save Footer */}
        <div className="border-t border-hairline bg-canvas/70 px-5 py-3.5 shrink-0 space-y-3">
          {draftLocation ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium text-ink truncate">
                  {draftLocation.cityNameAr}
                  {draftLocation.regionNameAr && draftLocation.regionNameAr !== draftLocation.cityNameAr
                    ? `، ${draftLocation.regionNameAr}`
                    : ''}
                  {`، ${draftLocation.countryNameAr}`}
                </p>
                <p className="text-[11px] text-ink-muted truncate">
                  {activeMethodLabel}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-ink-secondary shrink-0">
                {sampleLoading ? (
                  <span className="text-ink-muted">جاري المعاينة...</span>
                ) : sampleTimings ? (
                  <>
                    <span className="inline-flex items-center gap-1 text-ink-muted">
                      <Clock className="h-3.5 w-3.5 text-accent" strokeWidth={1.45} />
                      <span>{sampleTimings.localClock}</span>
                    </span>
                    <span>الفجر {sampleTimings.fajr}</span>
                    <span>المغرب {sampleTimings.maghrib}</span>
                  </>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-ink-muted">اختر دولة ومحافظة أو استخدم البحث أعلاه</p>
          )}

          <button
            type="button"
            disabled={!draftLocation}
            onClick={() => {
              if (!draftLocation) return;
              onSaveLocation(draftLocation);
              onClose();
            }}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[var(--midad-accent)] px-6 text-[14px] font-medium text-[var(--midad-on-accent)] transition-opacity hover:opacity-95 disabled:opacity-45 cursor-pointer"
          >
            <Check className="h-4 w-4" strokeWidth={1.8} />
            <span>حفظ وتحديث المواقيت</span>
          </button>
        </div>
      </div>
    </div>
  );
};

import { useEffect, useMemo, useRef, useState } from 'react';
import { Bike, Bookmark, Check, Loader2, MapPin, Navigation, Store, X } from 'lucide-react';
import {
  AddressSuggestion,
  KANDALAKSHA_CENTER,
  searchLocalKandalakshaStreets,
} from '../data/kandalakshaStreets';
import {
  STORE_INFO,
  SavedAddress,
  loadSavedAddresses,
  removeSavedAddress,
  upsertSavedAddress,
} from '../types/store';

interface CheckoutMapPickerProps {
  deliveryType: 'delivery' | 'pickup';
  address: string;
  apartment: string;
  savedAddressesVersion?: number;
  allowDelivery?: boolean;
  allowPickup?: boolean;
  pickupDiscountPercent?: number;
  workHoursLabel?: string;
  onChangeDeliveryType: (mode: 'delivery' | 'pickup') => void;
  onChangeAddress: (address: string) => void;
  onChangeApartment: (apartment: string) => void;
  onSavedAddressesChange?: (next: SavedAddress[]) => void;
}

declare global {
  interface Window {
    ymaps: any;
  }
}

const CUSTOMER_PROFILE_KEY = 'piknik51_customer_profile_v1';

export function CheckoutMapPicker({
  deliveryType,
  address,
  apartment,
  savedAddressesVersion = 0,
  allowDelivery = true,
  allowPickup = true,
  pickupDiscountPercent = 0,
  workHoursLabel,
  onChangeDeliveryType,
  onChangeAddress,
  onChangeApartment,
  onSavedAddressesChange,
}: CheckoutMapPickerProps) {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedPickupId, setSelectedPickupId] = useState<string>(() => {
    const matched = STORE_INFO.addresses.find((a) => address.includes(a.shortStreet));
    return matched ? matched.id : 'sovetskaya';
  });
  const [geoNotice, setGeoNotice] = useState('');
  const [locating, setLocating] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>(() => loadSavedAddresses());
  const [isSavingAddressOpen, setIsSavingAddressOpen] = useState(false);
  const [customAddressLabel, setCustomAddressLabel] = useState('');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const placemarkRef = useRef<any>(null);
  const debounceRef = useRef<number | null>(null);
  const deliveryTypeRef = useRef(deliveryType);
  const suggestionsBoxRef = useRef<HTMLDivElement | null>(null);
  const lastPickedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    deliveryTypeRef.current = deliveryType;
  }, [deliveryType]);

  useEffect(() => {
    setSavedAddresses(loadSavedAddresses());
  }, [savedAddressesVersion]);

  const currentNormAddr = address.trim().toLowerCase().replace(/\s+/g, ' ');
  const currentNormApt = apartment.trim().toLowerCase().replace(/\s+/g, ' ');
  const isCurrentAddressSaved = useMemo(
    () =>
      savedAddresses.some(
        (item) =>
          item.address.trim().toLowerCase().replace(/\s+/g, ' ') === currentNormAddr &&
          (item.apartment || '').trim().toLowerCase().replace(/\s+/g, ' ') === currentNormApt,
      ),
    [savedAddresses, currentNormAddr, currentNormApt],
  );

  useEffect(() => {
    if (isCurrentAddressSaved || address.trim().length < 3) {
      setIsSavingAddressOpen(false);
      setCustomAddressLabel('');
    }
  }, [isCurrentAddressSaved, address]);

  // Close suggestions dropdown cleanly on outside tap/click or Escape
  useEffect(() => {
    if (!showSuggestions) return;
    const handleOutside = (e: Event) => {
      if (suggestionsBoxRef.current && !suggestionsBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showSuggestions]);

  // Initialize Yandex Map
  useEffect(() => {
    let isMounted = true;

    const initMap = () => {
      if (!window.ymaps || !mapContainerRef.current || !isMounted) return;

      window.ymaps.ready(() => {
        if (!mapContainerRef.current || !isMounted) return;
        if (mapInstanceRef.current) {
          mapInstanceRef.current.destroy();
          mapInstanceRef.current = null;
        }

        const currentStore =
          STORE_INFO.addresses.find((a) => a.id === selectedPickupId) || STORE_INFO.addresses[0];
        const initialCoords =
          deliveryType === 'pickup'
            ? [currentStore.lat, currentStore.lng]
            : KANDALAKSHA_CENTER;

        const map = new window.ymaps.Map(mapContainerRef.current, {
          center: initialCoords,
          zoom: 15,
          controls: ['zoomControl'],
        });

        const placemark = new window.ymaps.Placemark(
          initialCoords,
          {
            balloonContent: deliveryType === 'pickup' ? currentStore.street : 'Точка доставки',
          },
          {
            preset: 'islands#yellowDotIcon',
            draggable: deliveryType === 'delivery',
          },
        );

        placemark.events.add('dragend', async () => {
          const coords = placemark.geometry.getCoordinates();
          await handleMapPick(coords[0], coords[1]);
        });

        map.events.add('click', async (e: any) => {
          if (deliveryTypeRef.current !== 'delivery') return;
          const coords = e.get('coords');
          placemark.geometry.setCoordinates(coords);
          await handleMapPick(coords[0], coords[1]);
        });

        map.geoObjects.add(placemark);
        mapInstanceRef.current = map;
        placemarkRef.current = placemark;

        setTimeout(() => {
          map.container.fitToViewport();
          if (deliveryType === 'pickup') {
            const store =
              STORE_INFO.addresses.find((a) => a.id === selectedPickupId) ||
              STORE_INFO.addresses[0];
            placemark.geometry.setCoordinates([store.lat, store.lng]);
            map.setCenter([store.lat, store.lng], 16, { duration: 300 });
          }
        }, 150);
      });
    };

    if (window.ymaps && window.ymaps.ready) {
      initMap();
    } else {
      const checkInterval = setInterval(() => {
        if (window.ymaps && window.ymaps.ready) {
          clearInterval(checkInterval);
          initMap();
        }
      }, 100);
      return () => {
        isMounted = false;
        clearInterval(checkInterval);
        if (mapInstanceRef.current) {
          mapInstanceRef.current.destroy();
          mapInstanceRef.current = null;
        }
      };
    }

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.destroy();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Sync pickup vs delivery mode & restore saved delivery address when returning from pickup
  useEffect(() => {
    const store =
      STORE_INFO.addresses.find((a) => a.id === selectedPickupId) || STORE_INFO.addresses[0];

    setShowSuggestions(false);

    if (deliveryType === 'pickup') {
      onChangeAddress(store.street);
      onChangeApartment('');
      setGeoNotice('');

      const updatePin = () => {
        const map = mapInstanceRef.current;
        const placemark = placemarkRef.current;
        if (map && placemark && window.ymaps) {
          placemark.options.set('draggable', false);
          const coords: [number, number] = [store.lat, store.lng];
          placemark.geometry.setCoordinates(coords);
          placemark.properties.set('balloonContent', store.street);
          map.setCenter(coords, 16, { duration: 300 });
        }
      };

      updatePin();
      const t1 = setTimeout(updatePin, 100);
      const t2 = setTimeout(updatePin, 350);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    } else {
      const map = mapInstanceRef.current;
      const placemark = placemarkRef.current;
      if (map && placemark) {
        placemark.options.set('draggable', true);
      }
      if (STORE_INFO.addresses.some((a) => a.street === address)) {
        try {
          const raw = localStorage.getItem(CUSTOMER_PROFILE_KEY);
          const saved = raw ? (JSON.parse(raw) as { address?: string; apartment?: string }) : null;
          onChangeAddress(saved?.address || '');
          if (saved?.apartment) {
            onChangeApartment(saved.apartment);
          }
        } catch {
          onChangeAddress('');
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deliveryType, selectedPickupId]);

  const handleMapPick = async (lat: number, lng: number, fromGeolocation = false): Promise<boolean> => {
    if (!fromGeolocation) {
      setGeoNotice('');
    }
    setShowSuggestions(false);
    setSuggestions([]);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);

    try {
      const res = await fetch(`/api/geocode/kandalaksha?lat=${lat}&lng=${lng}`);
      const data = (await res.json()) as { outsideCity?: boolean; results?: AddressSuggestion[] };
      if (data.outsideCity) {
        setGeoNotice('По координатам вы за пределами г. Кандалакша — укажите адрес в городе вручную или на карте');
        return false;
      }
      if (data.results && data.results.length > 0) {
        lastPickedCoordsRef.current = { lat, lng };
        onChangeAddress(data.results[0].label);
        if (fromGeolocation) {
          setGeoNotice('Адрес определён по вашей геолокации');
        }
        return true;
      }
    } catch {
      if (fromGeolocation) {
        setGeoNotice('Не удалось определить адрес по координатам');
      }
    }
    return false;
  };

  const handleStreetChange = (val: string) => {
    onChangeAddress(val);
    setGeoNotice('');

    if (debounceRef.current) window.clearTimeout(debounceRef.current);

    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setShowSuggestions(false);
      setSuggestions([]);
      return;
    }

    const localMatches = searchLocalKandalakshaStreets(val);
    setSuggestions(localMatches);
    setShowSuggestions(localMatches.length > 0);

    if (trimmed.length >= 3) {
      debounceRef.current = window.setTimeout(async () => {
        try {
          const res = await fetch(
            `/api/geocode/kandalaksha?q=${encodeURIComponent(trimmed)}`,
          );
          const data = (await res.json()) as { results?: AddressSuggestion[] };
          if (data.results && data.results.length > 0) {
            const combined = [...data.results];
            for (const loc of localMatches) {
              if (!combined.some((c) => c.label.toLowerCase() === loc.label.toLowerCase())) {
                combined.push(loc);
              }
            }
            const next = combined.slice(0, 7);
            setSuggestions(next);
            setShowSuggestions(next.length > 0);
          }
        } catch {
          // Keep local suggestions
        }
      }, 280);
    }
  };

  const handlePickSuggestion = (item: AddressSuggestion) => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    onChangeAddress(item.label);
    lastPickedCoordsRef.current = { lat: item.lat, lng: item.lng };
    setShowSuggestions(false);
    setSuggestions([]);
    if (mapInstanceRef.current && placemarkRef.current) {
      placemarkRef.current.geometry.setCoordinates([item.lat, item.lng]);
      mapInstanceRef.current.setCenter([item.lat, item.lng], 16, { duration: 300 });
    }
  };

  const handleSelectSavedAddress = async (saved: SavedAddress) => {
    setShowSuggestions(false);
    setSuggestions([]);
    setGeoNotice('');
    onChangeAddress(saved.address);
    onChangeApartment(saved.apartment || '');

    if (typeof saved.lat === 'number' && typeof saved.lng === 'number') {
      lastPickedCoordsRef.current = { lat: saved.lat, lng: saved.lng };
      if (mapInstanceRef.current && placemarkRef.current) {
        placemarkRef.current.geometry.setCoordinates([saved.lat, saved.lng]);
        mapInstanceRef.current.setCenter([saved.lat, saved.lng], 16, { duration: 300 });
      }
      return;
    }

    try {
      const res = await fetch(
        `/api/geocode/kandalaksha?q=${encodeURIComponent(saved.address)}`,
      );
      const data = (await res.json()) as { results?: AddressSuggestion[] };
      const first = data.results?.[0];
      if (first && mapInstanceRef.current && placemarkRef.current) {
        lastPickedCoordsRef.current = { lat: first.lat, lng: first.lng };
        placemarkRef.current.geometry.setCoordinates([first.lat, first.lng]);
        mapInstanceRef.current.setCenter([first.lat, first.lng], 16, { duration: 300 });
      }
    } catch {
      // Address text is still applied
    }
  };

  const handleSaveCurrentAddress = (labelOverride?: string) => {
    const trimmedAddr = address.trim();
    if (trimmedAddr.length < 3) return;
    const chosenLabel = (labelOverride ?? customAddressLabel).trim();
    const updated = upsertSavedAddress({
      address: trimmedAddr,
      apartment: apartment.trim(),
      label: chosenLabel || undefined,
      lat: lastPickedCoordsRef.current?.lat,
      lng: lastPickedCoordsRef.current?.lng,
    });
    setSavedAddresses(updated);
    onSavedAddressesChange?.(updated);
    setIsSavingAddressOpen(false);
    setCustomAddressLabel('');
  };

  const handleRemoveSavedAddress = (id: string) => {
    const next = removeSavedAddress(id);
    setSavedAddresses(next);
    onSavedAddressesChange?.(next);
  };

  const applyGeolocationCoords = async (latitude: number, longitude: number) => {
    const insideCity = await handleMapPick(latitude, longitude, true);
    if (insideCity && mapInstanceRef.current && placemarkRef.current) {
      placemarkRef.current.geometry.setCoordinates([latitude, longitude]);
      mapInstanceRef.current.setCenter([latitude, longitude], 16, { duration: 300 });
    }
    setLocating(false);
  };

  const handleLocateMe = () => {
    if (locating) return;
    if (!navigator.geolocation) {
      setGeoNotice('Геолокация не поддерживается браузером');
      return;
    }

    setLocating(true);
    setGeoNotice('Определяем ваше местоположение...');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void applyGeolocationCoords(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setLocating(false);
          setGeoNotice('Доступ к геолокации запрещён — разрешите доступ в браузере или выберите дом на карте');
          return;
        }
        // Fallback try with lower accuracy / cached position
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            void applyGeolocationCoords(pos.coords.latitude, pos.coords.longitude);
          },
          () => {
            setLocating(false);
            setGeoNotice('Не удалось определить геолокацию — укажите адрес вручную или точкой на карте');
          },
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 },
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  };

  return (
    <div className="rounded-2xl overflow-hidden border border-white/15 bg-[#0C0D0D]">
      <div className="relative h-[240px] w-full bg-[#1C1E1D]">
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        <div className="absolute top-3 inset-x-3 z-[450] flex items-center justify-center">
          <div className="w-full max-w-sm bg-[#0C0D0D]/95 backdrop-blur-md rounded-full p-1 flex items-center border border-white/15 shadow-lg">
            {allowDelivery && (
              <button
                type="button"
                onClick={() => onChangeDeliveryType('delivery')}
                className={`flex-1 h-9 rounded-full text-xs font-semibold tracking-wide flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  deliveryType === 'delivery'
                    ? 'bg-[#FACC15] text-[#0C0D0D]'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                <Bike className="w-3.5 h-3.5 shrink-0" />
                <span>ДОСТАВКА</span>
              </button>
            )}
            {allowPickup && (
              <button
                type="button"
                onClick={() => onChangeDeliveryType('pickup')}
                className={`flex-1 h-9 rounded-full text-xs font-semibold tracking-wide flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  deliveryType === 'pickup'
                    ? 'bg-[#FACC15] text-[#0C0D0D]'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {pickupDiscountPercent > 0
                    ? `САМОВЫВОЗ −${pickupDiscountPercent}%`
                    : 'САМОВЫВОЗ'}
                </span>
              </button>
            )}
          </div>
        </div>

        {deliveryType === 'delivery' && (
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            aria-label="Определить моё местоположение"
            className="absolute bottom-3 right-3 z-[450] h-9 px-3.5 rounded-full bg-[#0C0D0D]/95 text-[#FACC15] border border-[#FACC15]/40 shadow-lg flex items-center gap-1.5 text-xs font-semibold hover:bg-[#171918] hover:border-[#FACC15] disabled:opacity-75 transition-colors cursor-pointer"
          >
            {locating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Navigation className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{locating ? 'Ищем...' : 'Моё местоположение'}</span>
          </button>
        )}
      </div>

      <div className="p-4 space-y-3 border-t border-white/10">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-white">
            {deliveryType === 'delivery'
              ? 'Укажите адрес на карте или строкой'
              : 'Выберите пункт самовывоза'}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FACC15]">
            <MapPin className="w-3.5 h-3.5" />
            <span>г. Кандалакша</span>
          </span>
        </div>

        {deliveryType === 'delivery' ? (
          <div className="space-y-2.5 relative">
            {savedAddresses.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-white/55">
                  Сохранённые адреса
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedAddresses.map((saved) => {
                    const isSelected =
                      saved.address.trim().toLowerCase().replace(/\s+/g, ' ') === currentNormAddr &&
                      (saved.apartment || '').trim().toLowerCase().replace(/\s+/g, ' ') ===
                        currentNormApt;
                    const shortStreet = saved.address
                      .replace(/^г\.\s*Кандалакша,\s*/i, '')
                      .trim();
                    return (
                      <div
                        key={saved.id}
                        className={`inline-flex items-center max-w-full rounded-lg border text-xs transition-colors ${
                          isSelected
                            ? 'border-[#FACC15] bg-[#FACC15]/15 text-white'
                            : 'border-white/15 bg-[#171918] text-white/80 hover:border-white/30'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectSavedAddress(saved)}
                          className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 text-left min-w-0 cursor-pointer"
                        >
                          {saved.label && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FACC15]/20 text-[#FACC15] text-[10px] font-semibold shrink-0">
                              {saved.label}
                            </span>
                          )}
                          <span className="truncate max-w-[200px] sm:max-w-[240px]">
                            {shortStreet}
                            {saved.apartment ? `, ${saved.apartment}` : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedAddress(saved.id)}
                          aria-label={`Удалить адрес ${shortStreet}`}
                          className="p-1.5 text-white/40 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="relative" ref={suggestionsBoxRef}>
              <input
                type="text"
                autoComplete="off"
                value={address}
                onBlur={() => {
                  window.setTimeout(() => setShowSuggestions(false), 150);
                }}
                onChange={(e) => handleStreetChange(e.target.value)}
                placeholder="Улица, дом (только г. Кандалакша)"
                aria-label="Улица и дом в г. Кандалакша"
                className="w-full h-11 px-3.5 rounded-xl bg-[#171918] border border-white/15 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-[#FACC15]"
              />

              {showSuggestions && suggestions.length > 0 && (
                <ul className="absolute left-0 right-0 top-full mt-1.5 max-h-44 overflow-y-auto rounded-xl bg-[#171918] border border-white/15 shadow-2xl divide-y divide-white/10 z-[500]">
                  {suggestions.map((item) => (
                    <li key={item.label}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handlePickSuggestion(item);
                        }}
                        onClick={() => handlePickSuggestion(item)}
                        className="w-full px-3.5 py-2.5 text-left text-xs text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-2"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <input
              type="text"
              value={apartment}
              onChange={(e) => onChangeApartment(e.target.value)}
              placeholder="Подъезд, этаж, квартира"
              aria-label="Подъезд, этаж, квартира"
              className="w-full h-11 px-3.5 rounded-xl bg-[#171918] border border-white/15 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-[#FACC15]"
            />

            {address.trim().length >= 3 && !isCurrentAddressSaved && (
              <div>
                {!isSavingAddressOpen ? (
                  <button
                    type="button"
                    onClick={() => setIsSavingAddressOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FACC15] hover:text-[#EAB308] transition-colors cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>Сохранить этот адрес</span>
                  </button>
                ) : (
                  <div className="p-2.5 rounded-xl bg-[#171918] border border-white/15 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {['Дом', 'Работа', 'Дача'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleSaveCurrentAddress(preset)}
                          className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-[#FACC15] hover:text-[#0C0D0D] text-xs font-medium text-white transition-colors cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setIsSavingAddressOpen(false)}
                        className="ml-auto p-1 text-white/50 hover:text-white cursor-pointer"
                        aria-label="Отменить сохранение адреса"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={customAddressLabel}
                        onChange={(e) => setCustomAddressLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveCurrentAddress();
                          }
                        }}
                        placeholder="Название (например, Родители) или пусто"
                        aria-label="Название сохранённого адреса"
                        className="flex-1 h-9 px-3 rounded-lg bg-[#0C0D0D] border border-white/15 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#FACC15]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveCurrentAddress()}
                        className="h-9 px-3 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Сохранить</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {STORE_INFO.addresses.map((store) => {
              const isSelected = selectedPickupId === store.id;
              return (
                <button
                  key={store.id}
                  type="button"
                  onClick={() => setSelectedPickupId(store.id)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#FACC15] bg-[#FACC15]/15 text-white'
                      : 'border-white/15 bg-[#171918] text-white/80 hover:border-white/30'
                  }`}
                >
                  <div className="text-sm font-semibold text-white">{store.shortStreet}</div>
                  <div className="text-xs text-[#FACC15] mt-0.5">
                    {workHoursLabel || store.hours}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {geoNotice && (
          <p className="text-xs text-[#FACC15]" role="status">
            {geoNotice}
          </p>
        )}
      </div>
    </div>
  );
}

import partnerFastfoodHero from '../assets/images/partner_fastfood_hero_1795770680718.jpg';
import heroSlideMeat from '../assets/images/hero_slide_meat_1795875496856.jpg';
import heroSlideFish from '../assets/images/hero_slide_fish_1795875496507.jpg';
import heroSlideDumplings from '../assets/images/hero_slide_dumplings_1795875497871.jpg';
import heroSlideShashlyk from '../assets/images/hero_slide_shashlyk_1795875497241.jpg';
import heroSlideMince from '../assets/images/hero_slide_mince_1795878708933.jpg';
import heroSlidePoultry from '../assets/images/hero_slide_poultry_1795878709316.jpg';
import heroSlideCheese from '../assets/images/hero_slide_cheese_1795878708839.jpg';
import heroSlidePets from '../assets/images/hero_slide_pets_1795878710079.jpg';

export const HERO_PRESET_IMAGES: Array<{ key: string; label: string; src: string }> = [
  { key: 'preset:cafe-vacancy', label: 'Кафе «Пикник» · Вакансия', src: '/assets/piknik/cafe_vacancy.webp' },
  { key: 'preset:partner', label: 'Кафе / Еда «Пелемешка»', src: partnerFastfoodHero },
  { key: 'preset:meat', label: 'Мясо', src: heroSlideMeat },
  { key: 'preset:fish', label: 'Рыба и морепродукты', src: heroSlideFish },
  { key: 'preset:shashlyk', label: 'Шашлык', src: heroSlideShashlyk },
  { key: 'preset:dumplings', label: 'Пельмени', src: heroSlideDumplings },
  { key: 'preset:mince', label: 'Фарш', src: heroSlideMince },
  { key: 'preset:poultry', label: 'Птица', src: heroSlidePoultry },
  { key: 'preset:cheese', label: 'Бакалея и сыры', src: heroSlideCheese },
  { key: 'preset:pets', label: 'Еда для питомцев', src: heroSlidePets },
];

const PRESET_MAP: Record<string, string> = Object.fromEntries(
  HERO_PRESET_IMAGES.map((item) => [item.key, item.src]),
);

export function resolveHeroSlideImage(rawImage?: string, fallbackCategoryName?: string): string {
  const trimmed = (rawImage || '').trim();
  if (trimmed && PRESET_MAP[trimmed]) {
    return PRESET_MAP[trimmed];
  }
  if (trimmed) {
    return trimmed;
  }
  const lower = (fallbackCategoryName || '').toLowerCase();
  if (lower.includes('рыб')) return heroSlideFish;
  if (lower.includes('шашлык')) return heroSlideShashlyk;
  if (lower.includes('пельм')) return heroSlideDumplings;
  if (lower.includes('фарш')) return heroSlideMince;
  if (lower.includes('птиц')) return heroSlidePoultry;
  if (lower.includes('бакале') || lower.includes('сыр')) return heroSlideCheese;
  if (lower.includes('питом') || lower.includes('живот')) return heroSlidePets;
  return heroSlideMeat;
}

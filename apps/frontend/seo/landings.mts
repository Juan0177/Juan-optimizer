/**
 * `/fr/`, `/ja/`…: the app's home page in its other languages, so that search engines find it in
 * them. The app opens in that language.
 */
// biome-ignore lint/style/noRestrictedImports: build-time Node code, by the same rule as the app
import { directionOf } from '../../../libs/gi/i18n/src/siteLanguage'
import { alternates, numberLinks, readTexts } from './language.mts'
import { folderOf } from './paths'
import {
  esc,
  fitDescription,
  type Options,
  publicUrl,
  readJson,
} from './shell.mts'

type Landing = {
  lang: string
  /** the app's code for it, where browsers have another (libs/gi/i18n: siteLanguage.ts) */
  siteCode?: string
  ogLocale: string
  description: string
  tagline: string
  /** read before the tagline by screen readers (the name itself is the wordmark image) */
  srName: string
  intro: string
  needsJs: string
  loading: string
  imageAlt: string
}
/** The app's languages besides English. Game terms as in the game's own text (docs/glossaries) */
const LANDINGS: Landing[] = [
  {
    lang: 'fr',
    ogLocale: 'fr_FR',
    description:
      'Optimiseur Genshin Impact gratuit : les meilleurs artéfacts, armes et équipes de chaque personnage, depuis votre inventaire, avec le calcul complet des dégâts.',
    tagline: "Optimiseur d'artéfacts et de builds pour Genshin Impact",
    srName: 'Stellar Optimizer : ',
    intro:
      'Trouvez les meilleurs artéfacts, armes et équipes pour chaque personnage à partir de votre propre inventaire, avec le calcul complet des dégâts. Gratuit, sans compte, directement dans votre navigateur.',
    needsJs: 'Stellar Optimizer a besoin de JavaScript pour fonctionner.',
    loading: 'Chargement de Stellar Optimizer',
    imageAlt:
      "Stellar Optimizer : optimiseur de builds Genshin Impact, avec un résultat de DPS d'équipe",
  },
  {
    lang: 'es',
    ogLocale: 'es_ES',
    description:
      'Optimizador gratuito de Genshin Impact: los mejores artefactos, armas y equipos para cada personaje, desde tu inventario, con el cálculo completo del daño.',
    tagline: 'Optimizador de artefactos y builds para Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Encuentra los mejores artefactos, armas y equipos para cada personaje a partir de tu propio inventario, con el cálculo completo del daño. Gratis, sin cuenta y en tu navegador.',
    needsJs: 'Stellar Optimizer necesita JavaScript para funcionar.',
    loading: 'Cargando Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: optimizador de builds de Genshin Impact, con un resultado de DPS de equipo',
  },
  {
    lang: 'pt',
    ogLocale: 'pt_BR',
    description:
      'Otimizador gratuito de Genshin Impact: os melhores artefatos, armas e equipes para cada personagem, a partir do seu inventário, com o cálculo completo do dano.',
    tagline: 'Otimizador de artefatos e builds para Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Encontre os melhores artefatos, armas e equipes para cada personagem a partir do seu próprio inventário, com o cálculo completo do dano. Grátis, sem conta e no seu navegador.',
    needsJs: 'O Stellar Optimizer precisa de JavaScript para funcionar.',
    loading: 'Carregando o Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: otimizador de builds de Genshin Impact, com um resultado de DPS de equipe',
  },
  {
    lang: 'it',
    ogLocale: 'it_IT',
    description:
      'Ottimizzatore gratuito per Genshin Impact: i migliori manufatti, armi e squadre per ogni personaggio, dal tuo inventario, con il calcolo completo dei danni.',
    tagline: 'Ottimizzatore di manufatti e build per Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Trova i migliori manufatti, armi e squadre per ogni personaggio a partire dal tuo inventario, con il calcolo completo dei danni. Gratis, senza account, direttamente nel browser.',
    needsJs: 'Stellar Optimizer ha bisogno di JavaScript per funzionare.',
    loading: 'Caricamento di Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: ottimizzatore di build per Genshin Impact, con un risultato di DPS di squadra',
  },
  {
    lang: 'de',
    ogLocale: 'de_DE',
    description:
      'Kostenloser Optimizer und Schadensrechner für Genshin Impact: die besten Artefakte, Waffen und Teams für jede Figur, aus deinem eigenen Inventar.',
    tagline: 'Artefakt- und Build-Optimizer für Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Finde die besten Artefakte, Waffen und Teams für jede Figur aus deinem eigenen Inventar, mit vollständiger Schadensberechnung. Kostenlos, ohne Konto, direkt im Browser.',
    needsJs: 'Stellar Optimizer braucht JavaScript.',
    loading: 'Stellar Optimizer wird geladen',
    imageAlt:
      'Stellar Optimizer: Build-Optimizer für Genshin Impact, mit dem DPS-Ergebnis eines Teams',
  },
  {
    lang: 'ja',
    ogLocale: 'ja_JP',
    description:
      '原神の無料最適化ツール。手持ちの聖遺物と武器から、各キャラクターに最適なビルドとチームを、ダメージとチームDPSの計算つきで見つけます。登録不要、ブラウザだけで使えます。',
    tagline: '原神の聖遺物・ビルド最適化ツール',
    srName: 'Stellar Optimizer: ',
    intro:
      '手持ちの聖遺物と武器から、各キャラクターに最適なビルドとチームを、完全なダメージ計算で見つけます。無料、アカウント不要、ブラウザだけで使えます。',
    needsJs: 'Stellar Optimizerの利用にはJavaScriptが必要です。',
    loading: 'Stellar Optimizerを読み込み中',
    imageAlt:
      'Stellar Optimizer: 原神のビルド最適化ツール、チームDPSの計算結果',
  },
  {
    lang: 'ko',
    ogLocale: 'ko_KR',
    description:
      '무료 원신 최적화 도구: 내 보관함의 성유물과 무기로 캐릭터마다 최고의 빌드와 팀을 찾고, 피해와 팀 DPS를 계산합니다. 계정 없이 브라우저에서 바로 쓸 수 있습니다.',
    tagline: '원신 성유물·빌드 최적화 도구',
    srName: 'Stellar Optimizer: ',
    intro:
      '내 보관함의 성유물과 무기로 캐릭터마다 최고의 빌드와 팀을 완전한 피해 계산으로 찾아보세요. 무료이고, 계정 없이 브라우저에서 바로 쓸 수 있습니다.',
    needsJs: 'Stellar Optimizer를 사용하려면 JavaScript가 필요합니다.',
    loading: 'Stellar Optimizer 불러오는 중',
    imageAlt: 'Stellar Optimizer: 원신 빌드 최적화 도구, 팀 DPS 계산 결과',
  },
  {
    lang: 'zh-Hans',
    siteCode: 'chs',
    ogLocale: 'zh_CN',
    description:
      '免费的原神配装优化器和伤害计算器：用你背包里的圣遗物和武器，为每个角色找出最佳配装和队伍，并计算伤害和队伍DPS。无需注册，打开浏览器即可使用。',
    tagline: '原神圣遗物与配装优化器',
    srName: 'Stellar Optimizer：',
    intro:
      '用你自己背包里的圣遗物和武器，为每个角色找出最佳配装和队伍，伤害计算完整。免费，无需账号，直接在浏览器中使用。',
    needsJs: 'Stellar Optimizer 需要启用 JavaScript 才能运行。',
    loading: '正在加载 Stellar Optimizer',
    imageAlt: 'Stellar Optimizer：原神配装优化器，队伍DPS的计算结果',
  },
  {
    lang: 'zh-Hant',
    siteCode: 'cht',
    ogLocale: 'zh_TW',
    description:
      '免費的原神配裝最佳化與傷害計算工具：用你庫存裡的聖遺物和武器，為每個角色找出最佳配裝和隊伍，並計算傷害與隊伍DPS。免註冊，開啟瀏覽器即可使用。',
    tagline: '原神聖遺物與配裝最佳化工具',
    srName: 'Stellar Optimizer：',
    intro:
      '用你自己庫存裡的聖遺物和武器，為每個角色找出最佳配裝和隊伍，傷害計算完整。免費、免帳號，直接在瀏覽器中使用。',
    needsJs: 'Stellar Optimizer 需要啟用 JavaScript 才能運作。',
    loading: '正在載入 Stellar Optimizer',
    imageAlt: 'Stellar Optimizer：原神配裝最佳化工具，隊伍DPS的計算結果',
  },
  {
    lang: 'ru',
    ogLocale: 'ru_RU',
    description:
      'Бесплатный оптимизатор и калькулятор урона Genshin Impact: лучшие артефакты, оружие и отряды для каждого персонажа из вашего инвентаря.',
    tagline: 'Оптимизатор артефактов и билдов для Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Найдите лучшие артефакты, оружие и отряды для каждого персонажа из собственного инвентаря, с полным расчётом урона. Бесплатно, без регистрации, прямо в браузере.',
    needsJs: 'Для работы Stellar Optimizer нужен JavaScript.',
    loading: 'Загрузка Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: оптимизатор билдов для Genshin Impact, с результатом DPS отряда',
  },
  {
    lang: 'id',
    ogLocale: 'id_ID',
    description:
      'Pengoptimal build dan kalkulator damage Genshin Impact gratis: artefak, senjata, dan tim terbaik untuk setiap karakter, dari inventarismu sendiri.',
    tagline: 'Pengoptimal artefak dan build untuk Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Temukan artefak, senjata, dan tim terbaik untuk setiap karakter dari inventarismu sendiri, dengan perhitungan damage lengkap. Gratis, tanpa akun, langsung di browser.',
    needsJs: 'Stellar Optimizer memerlukan JavaScript.',
    loading: 'Memuat Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: pengoptimal build Genshin Impact, dengan hasil DPS tim',
  },
  {
    lang: 'th',
    ogLocale: 'th_TH',
    description:
      'เครื่องมือปรับบิลด์และคำนวณความเสียหาย Genshin Impact ฟรี: หาอาร์ติแฟกต์ อาวุธ และทีมที่ดีที่สุดของตัวละครทุกตัวจากคลังของคุณ',
    tagline: 'เครื่องมือปรับอาร์ติแฟกต์และบิลด์สำหรับ Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'หาอาร์ติแฟกต์ อาวุธ และทีมที่ดีที่สุดของตัวละครทุกตัวจากคลังของคุณเอง พร้อมการคำนวณความเสียหายอย่างครบถ้วน ฟรี ไม่ต้องมีบัญชี ใช้ได้ทันทีในเบราว์เซอร์',
    needsJs: 'Stellar Optimizer ต้องใช้ JavaScript',
    loading: 'กำลังโหลด Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: เครื่องมือปรับบิลด์ Genshin Impact พร้อมผล DPS ของทีม',
  },
  {
    lang: 'tr',
    ogLocale: 'tr_TR',
    description:
      'Ücretsiz Genshin Impact hasar hesaplayıcısı ve dizilim optimize edici: envanterindekilerle her karakter için en iyi yadigarlar, silahlar ve takımlar.',
    tagline: 'Genshin Impact için yadigar ve dizilim optimize edici',
    srName: 'Stellar Optimizer: ',
    intro:
      'Kendi envanterindekilerle her karakter için en iyi yadigarları, silahları ve takımları tam hasar hesabıyla bul. Ücretsiz, hesap açmadan, doğrudan tarayıcında.',
    needsJs: "Stellar Optimizer'ın çalışması için JavaScript gerekir.",
    loading: 'Stellar Optimizer yükleniyor',
    imageAlt:
      'Stellar Optimizer: Genshin Impact dizilim optimize edici, bir takımın DPS sonucuyla',
  },
  {
    lang: 'vi',
    ogLocale: 'vi_VN',
    description:
      'Công cụ miễn phí tối ưu build và tính sát thương Genshin Impact: Thánh Di Vật, vũ khí và đội tốt nhất cho từng nhân vật, từ túi đồ của chính bạn.',
    tagline: 'Công cụ tối ưu Thánh Di Vật và build cho Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Tìm Thánh Di Vật, vũ khí và đội tốt nhất cho từng nhân vật từ túi đồ của chính bạn, với tính toán sát thương đầy đủ. Miễn phí, không cần tài khoản, dùng ngay trong trình duyệt.',
    needsJs: 'Stellar Optimizer cần JavaScript để hoạt động.',
    loading: 'Đang tải Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: công cụ tối ưu build Genshin Impact, với kết quả DPS của một đội',
  },
  {
    lang: 'pl',
    ogLocale: 'pl_PL',
    description:
      'Darmowy optymalizator do Genshin Impact: znajdź najlepsze artefakty, bronie i drużyny dla każdej postaci z własnego ekwipunku, z pełnym obliczaniem obrażeń.',
    tagline: 'Optymalizacja artefaktów i buildów w Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Znajdź najlepsze artefakty, bronie i drużyny dla każdej postaci z własnego ekwipunku, z pełnym obliczaniem obrażeń. Za darmo, bez konta, prosto w przeglądarce.',
    needsJs: 'Stellar Optimizer wymaga JavaScript.',
    loading: 'Wczytywanie Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: optymalizacja buildów w Genshin Impact z wynikiem DPS drużyny',
  },
  {
    lang: 'ar',
    ogLocale: 'ar_AR',
    description:
      'أداة مجانية لتحسين البيلدات في Genshin Impact: أفضل أرتفاكت وأسلحة وفرق لكل شخصية من مخزونك، مع حساب كامل للضرر.',
    tagline: 'أداة تحسين الأرتفاكت والبيلدات في Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'إيجاد أفضل أرتفاكت وأسلحة وفرق لكل شخصية من مخزونك، مع حساب كامل للضرر. مجانا وبلا تسجيل، مباشرة في متصفحك.',
    needsJs: 'يحتاج Stellar Optimizer إلى JavaScript ليعمل.',
    loading: 'جار تحميل Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: أداة تحسين البيلدات في Genshin Impact، مع نتيجة DPS لفريق',
  },
  {
    lang: 'uk',
    ogLocale: 'uk_UA',
    description:
      'Безкоштовний оптимізатор для Genshin Impact: найкращі артефакти, зброя та команди для кожного персонажа з вашого інвентарю, з повним розрахунком шкоди.',
    tagline: 'Оптимізатор артефактів і білдів для Genshin Impact',
    srName: 'Stellar Optimizer: ',
    intro:
      'Знайдіть найкращі артефакти, зброю та команди для кожного персонажа з власного інвентарю, з повним розрахунком шкоди. Безкоштовно, без облікового запису, просто у браузері.',
    needsJs: 'Для роботи Stellar Optimizer потрібен JavaScript.',
    loading: 'Завантаження Stellar Optimizer',
    imageAlt:
      'Stellar Optimizer: оптимізатор білдів для Genshin Impact, з результатом DPS команди',
  },
]

/** `html` with its one match of `re` replaced (a build error once index.html no longer has it) */
function swap(
  html: string,
  re: RegExp,
  to: (match: string) => string,
  what: string
) {
  const found = [...html.matchAll(new RegExp(re.source, 'g'))].length
  if (found !== 1)
    throw new Error(`[seo-pages] index.html: ${found} × ${what}, expected 1`)
  return html.replace(re, to)
}
const setMeta = (html: string, key: string, value: string) =>
  swap(
    html,
    new RegExp(`<meta\\s+(?:name|property)="${key}"\\s+content="[^"]*"`),
    (m) => m.replace(/content="[^"]*"/, `content="${esc(value)}"`),
    key
  )

/** The home page's canonical address and its versions in every language (hreflang) */
export function linkLanguages(html: string, opts: Options, url: string) {
  const site = publicUrl(opts)
  const links = [
    `<link rel="canonical" href="${url}" />`,
    ...alternates(site, ''),
  ].join('\n    ')
  return setMeta(
    swap(
      html.replace(
        /\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*" \/>/g,
        ''
      ),
      /<link rel="canonical" href="[^"]*" \/>/,
      () => links,
      'canonical link'
    ),
    'og:url',
    url
  )
}

function landingPage(html: string, l: Landing, opts: Options) {
  const folder = folderOf(l.lang)
  const url = publicUrl(opts) + folder
  const language = l.siteCode ?? l.lang
  const texts = readTexts(language)
  // (what the app sets it to once it runs)
  const title: string = readJson(
    `libs/gi/localization/assets/locales/${language}/ui.json`
  ).homeTitle
  const description = fitDescription(l.description, folder)
  let page = swap(
    html,
    /<html lang="en">/,
    () => `<html lang="${l.lang}" dir="${directionOf(l.lang)}">`,
    'html lang'
  )
  // the app's files are addressed from the root (./assets/…, ./sw.js); the app reads its
  // language from i18next's saved choice
  page = swap(
    page,
    /<base href="" \/>/,
    () =>
      `<base href="/" />\n    <script>try{localStorage.setItem('i18nextLng','${language}')}catch(e){}</script>`,
    'base'
  )
  page = swap(
    page,
    /<title>[^<]*<\/title>/,
    () => `<title>${esc(title)}</title>`,
    'title'
  )
  page = setMeta(page, 'description', description)
  for (const key of ['og:title', 'twitter:title'])
    page = setMeta(page, key, title)
  for (const key of ['og:description', 'twitter:description'])
    page = setMeta(page, key, description)
  page = setMeta(page, 'og:image:alt', l.imageAlt)
  page = swap(
    page,
    /<meta property="og:type" content="website" \/>/,
    (m) => `${m}\n    <meta property="og:locale" content="${l.ogLocale}" />`,
    'og:type'
  )
  page = swap(
    page,
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    (m) => {
      const ld = JSON.parse(m.replace(/^<script[^>]*>|<\/script>$/g, ''))
      for (const node of ld['@graph'])
        if (node['@type'] === 'WebApplication')
          Object.assign(node, {
            '@id': `${url}#app`,
            url,
            description,
            inLanguage: l.lang,
          })
      return `<script type="application/ld+json">${JSON.stringify(ld)}</script>`
    },
    'JSON-LD'
  )
  page = swap(
    page,
    /aria-label="Loading Stellar Optimizer"/,
    () => `aria-label="${esc(l.loading)}"`,
    'loading label'
  )
  page = swap(
    page,
    /<span class="sr-only">[^<]*<\/span>/,
    () => `<span class="sr-only">${esc(l.srName)}</span>`,
    'screen reader name'
  )
  page = swap(
    page,
    /<span class="boot-tag">[^<]*<\/span>/,
    () => `<span class="boot-tag">${esc(l.tagline)}</span>`,
    'tagline'
  )
  page = swap(
    page,
    /<noscript>\s*<div class="boot-more">[\s\S]*?<\/noscript>/,
    () => `<noscript>
          <div class="boot-more">
            <p>${esc(l.intro)}</p>
            <p class="boot-links">
              ${[...numberLinks(texts).map(([path, label]) => [folder + path, label]), ['faq/', texts.shell.faq]].map(([path, label]) => `<a href="${path}">${esc(label!)}</a>`).join('\n              · ')}
            </p>
            <p>${esc(l.needsJs)}</p>
          </div>
        </noscript>`,
    'noscript intro'
  )
  return linkLanguages(page, opts, url)
}

/** `html`, the app's home page as built, in each of its other languages: by file */
export const landingPages = (html: string, opts: Options) =>
  LANDINGS.map(
    (l) =>
      [`${folderOf(l.lang)}index.html`, landingPage(html, l, opts)] as const
  )

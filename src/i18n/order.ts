import type { Language } from './languages'

// Language order on ethereum.org before applying browser preferences.
export const languageOrder: Record<Language, string[]> = {
  ar: 'ur es de en id uk it pt-br bn pl ta tr cs te ru sw zh-tw zh-cn ar fr vi ko mr hi ja'.split(
    ' ',
  ),
  bn: 'ar uk en it id ur zh-tw ko cs ja de ta tr te pt-br pl fr bn vi mr ru zh-cn sw es hi'.split(
    ' ',
  ),
  cs: 'en ar bn cs zh-tw zh-cn fr hi id it ja ko mr de pl pt-br ru sw es ta te tr uk ur vi'.split(
    ' ',
  ),
  de: 'ar bn zh-tw zh-cn de en fr hi id it ja ko mr pl pt-br ru es sw ta te cs tr uk ur vi'.split(
    ' ',
  ),
  en: 'ar bn pt-br zh-cn zh-tw cs en fr de hi id it ja ko mr pl ru es sw ta te tr uk ur vi'.split(
    ' ',
  ),
  es: 'de ar bn cs zh-cn zh-tw ko es fr hi id en it ja mr pl pt-br ru sw ta te tr uk ur vi'.split(
    ' ',
  ),
  fr: 'de en ar bn zh-cn zh-tw ko es fr hi id it ja mr ur pl pt-br ru sw ta cs te tr uk vi'.split(
    ' ',
  ),
  hi: 'en ar id it ur ko zh-tw zh-cn cs de ja ta tr te pt-br pl fr bn mr uk ru vi es sw hi'.split(
    ' ',
  ),
  id: 'ar bn cs hi id en it ja de ko mr pl pt-br fr ru es sw ta te zh-cn zh-tw tr uk ur vi'.split(
    ' ',
  ),
  it: 'ar bn cs zh-cn zh-tw ko fr ja hi id en it mr pl pt-br ru es sw ta de te tr uk ur vi'.split(
    ' ',
  ),
  ja: 'ar it id uk ur es sw ta cs te de tr hi fr vi bn pl pt-br mr ru en ko zh-cn zh-tw ja'.split(
    ' ',
  ),
  ko: 'de ru mr vi bn sw es ar en ur uk it id ja zh-cn zh-tw cs ta te tr pt-br pl fr ko hi'.split(
    ' ',
  ),
  mr: 'ar en id it ur ko zh-tw zh-cn cs ja de ta tr te pt-br pl fr bn mr uk ru vi es sw hi'.split(
    ' ',
  ),
  pl: 'en ar bn zh-tw zh-cn cs fr hi es id ja ko mr de pl pt-br ru sw ta te tr uk ur vi it'.split(
    ' ',
  ),
  'pt-br':
    'de ar bn zh-cn zh-tw ko es fr hi id en it ja mr pl pt-br ru sw ta cs te tr uk ur vi'.split(
      ' ',
    ),
  ru: 'en ar bn vi id es it zh-tw zh-cn ko mr de pl pt-br ru sw ta te tr uk ur fr hi cs ja'.split(
    ' ',
  ),
  sw: 'ar bn cs zh-tw zh-cn fr hi es id en it ja de ko mr pl pt-br ru sw ta te tr uk ur vi'.split(
    ' ',
  ),
  ta: 'ar en it hi id uk ur zh-cn ko sw cs ta tr te zh-tw fr pt-br pl mr ru bn vi ja de es'.split(
    ' ',
  ),
  te: 'ar en id it uk ur ko cs zh-tw zh-cn ja de tr ta te pt-br pl fr bn mr ru vi es sw hi'.split(
    ' ',
  ),
  tr: 'de ar zh-cn bn cs id fr zh-tw hi en es it ja ko pl mr pt-br ru sw ta te tr uk ur vi'.split(
    ' ',
  ),
  uk: 'en ar bn vi hi id es it zh-cn zh-tw ko mr de pl pt-br ru sw ta te tr uk ur fr cs ja'.split(
    ' ',
  ),
  ur: 'ur it id en zh-cn bn pt-br pl ta tr te ja de cs zh-tw ru sw ar fr ko mr vi es hi uk'.split(
    ' ',
  ),
  vi: 'ar en pl bn pt-br de ko hi id mr ru ja fr cs sw ta es te tr zh-cn zh-tw uk ur vi it'.split(
    ' ',
  ),
  'zh-cn':
    'ar pl de ru fr zh-tw ko zh-cn cs mr bn pt-br ja sw te ta tr ur uk es it hi id en vi'.split(
      ' ',
    ),
  'zh-tw':
    'tr ja id hi es ta bn fr pl ar ru en te uk ur mr cs sw vi it pt-br de zh-tw ko zh-cn'.split(
      ' ',
    ),
}

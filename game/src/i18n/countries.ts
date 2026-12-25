// the English name of each country code a person's `nationality` may hold. game/test/countries.test.ts fails when a
// nationality of the runtime pack has no name here.
import { getTexts } from './lang.ts'

export const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  ARG: 'Argentina', BRA: 'Brazil', ITA: 'Italy', FRA: 'France', ESP: 'Spain', ENG: 'England', GER: 'Germany', DEU: 'Germany',
  NED: 'Netherlands', NLD: 'Netherlands', POR: 'Portugal', BEL: 'Belgium', URU: 'Uruguay', CRO: 'Croatia', SRB: 'Serbia',
  CZE: 'Czechia', SVK: 'Slovakia', SLO: 'Slovenia', POL: 'Poland', RUS: 'Russia', UKR: 'Ukraine', DEN: 'Denmark', SWE: 'Sweden',
  NOR: 'Norway', FIN: 'Finland', ISL: 'Iceland', GRE: 'Greece', TUR: 'Turkey', AUT: 'Austria', SUI: 'Switzerland',
  HUN: 'Hungary', ROU: 'Romania', BUL: 'Bulgaria', BIH: 'Bosnia and Herzegovina', MNE: 'Montenegro', MKD: 'North Macedonia',
  ALB: 'Albania', SCO: 'Scotland', WAL: 'Wales', NIR: 'Northern Ireland', IRL: 'Republic of Ireland', CMR: 'Cameroon',
  CIV: "Côte d'Ivoire", NGR: 'Nigeria', NGA: 'Nigeria', GHA: 'Ghana', SEN: 'Senegal', EGY: 'Egypt', MAR: 'Morocco',
  ALG: 'Algeria', TUN: 'Tunisia', RSA: 'South Africa', COD: 'DR Congo', CPV: 'Cape Verde', MEX: 'Mexico', USA: 'United States',
  CAN: 'Canada', CRC: 'Costa Rica', COL: 'Colombia', CHI: 'Chile', PER: 'Peru', PAR: 'Paraguay', ECU: 'Ecuador',
  VEN: 'Venezuela', BOL: 'Bolivia', JPN: 'Japan', KOR: 'South Korea', AUS: 'Australia', IRN: 'Iran', KSA: 'Saudi Arabia',
  CHN: 'China', LBR: 'Liberia', LBY: 'Libya', ISR: 'Israel', GEO: 'Georgia', BLR: 'Belarus', JAM: 'Jamaica', ARM: 'Armenia', YUG: 'Yugoslavia',
  URS: 'Soviet Union', TCH: 'Czechoslovakia', GDR: 'East Germany', FRG: 'West Germany', SCG: 'Serbia and Montenegro',
  ANG: 'Angola', AZE: 'Azerbaijan', BEN: 'Benin', BUR: 'Burkina Faso', CUB: 'Cuba', CUW: 'Curaçao', CYP: 'Cyprus',
  ERI: 'Eritrea', GAB: 'Gabon', GNB: 'Guinea-Bissau', GUI: 'Guinea', GUY: 'Guyana', HKG: 'Hong Kong', IDN: 'Indonesia',
  KAZ: 'Kazakhstan', KUW: 'Kuwait', KVX: 'Kosovo', LAT: 'Latvia', LTU: 'Lithuania', LUX: 'Luxembourg', MDA: 'Moldova',
  MLI: 'Mali', MLT: 'Malta', MOZ: 'Mozambique', NZL: 'New Zealand', PHI: 'Philippines', PRK: 'North Korea', QAT: 'Qatar',
  SGP: 'Singapore', SMR: 'San Marino', SYR: 'Syria', THA: 'Thailand', TJK: 'Tajikistan', TKM: 'Turkmenistan',
  TTO: 'Trinidad and Tobago', UAE: 'United Arab Emirates', UZB: 'Uzbekistan', ZAM: 'Zambia', ZIM: 'Zimbabwe', GUA: 'Guatemala',
  IND: 'India', IRQ: 'Iraq', LIE: 'Liechtenstein', MAS: 'Malaysia',
  // the nations of the legendary referees
  BRN: 'Bahrain', ESA: 'El Salvador', ETH: 'Ethiopia', GAM: 'Gambia', HON: 'Honduras', JOR: 'Jordan', LBN: 'Lebanon', MTN: 'Mauritania',
  OMA: 'Oman', RWA: 'Rwanda', SEY: 'Seychelles', SOM: 'Somalia',
}

/** the country's name in the language in force, else English; the stored code itself when both lack it. */
export const countryName = (code: string): string => getTexts().countries[code] ?? COUNTRY_NAMES[code] ?? code

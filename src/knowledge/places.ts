/**
 * Countries, regions and major cities. Used to
 * - find where the CV's owner lives (the contact block at the top of the CV),
 * - read where a posting is (an office city, or the countries a remote job accepts: "US only", "Europe", "EMEA"),
 * - decide whether the two fit (match/rules/location-rule.ts).
 */
export type Region = 'europe' | 'north-america' | 'latin-america' | 'asia-pacific' | 'middle-east' | 'africa';

export interface Country {
  readonly code: string;
  readonly name: string;
  readonly region: Region;
  readonly aliases?: readonly string[];
  /** Part of the EU / EEA, for postings that say "EU only". */
  readonly eu?: boolean;
}

const c = (code: string, name: string, region: Region, aliases: string[] = [], eu = false): Country => ({
  code, name, region, aliases, eu,
});

/** Left out because the words mean something else more often: Georgia (the US state), Jordan and Chad (first names). */
export const COUNTRIES: readonly Country[] = [
  // Europe
  c('DE', 'Germany', 'europe', ['Deutschland'], true),
  c('NL', 'Netherlands', 'europe', ['The Netherlands', 'Holland', 'Nederland'], true),
  c('FR', 'France', 'europe', [], true),
  c('ES', 'Spain', 'europe', ['España', 'Espana'], true),
  c('IT', 'Italy', 'europe', ['Italia'], true),
  c('PT', 'Portugal', 'europe', [], true),
  c('BE', 'Belgium', 'europe', ['Belgique', 'België'], true),
  c('LU', 'Luxembourg', 'europe', [], true),
  c('AT', 'Austria', 'europe', ['Österreich', 'Osterreich'], true),
  c('CH', 'Switzerland', 'europe', ['Schweiz', 'Suisse']),
  c('IE', 'Ireland', 'europe', [], true),
  c('GB', 'United Kingdom', 'europe', ['UK', 'U.K.', 'Great Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland']),
  c('DK', 'Denmark', 'europe', ['Danmark'], true),
  c('SE', 'Sweden', 'europe', ['Sverige'], true),
  c('NO', 'Norway', 'europe', ['Norge'], true),
  c('FI', 'Finland', 'europe', ['Suomi'], true),
  c('IS', 'Iceland', 'europe', [], true),
  c('PL', 'Poland', 'europe', ['Polska'], true),
  c('CZ', 'Czech Republic', 'europe', ['Czechia'], true),
  c('SK', 'Slovakia', 'europe', [], true),
  c('HU', 'Hungary', 'europe', [], true),
  c('RO', 'Romania', 'europe', [], true),
  c('BG', 'Bulgaria', 'europe', [], true),
  c('GR', 'Greece', 'europe', [], true),
  c('HR', 'Croatia', 'europe', [], true),
  c('SI', 'Slovenia', 'europe', [], true),
  c('EE', 'Estonia', 'europe', [], true),
  c('LV', 'Latvia', 'europe', [], true),
  c('LT', 'Lithuania', 'europe', [], true),
  c('CY', 'Cyprus', 'europe', [], true),
  c('MT', 'Malta', 'europe', [], true),
  c('RS', 'Serbia', 'europe'),
  c('UA', 'Ukraine', 'europe'),
  c('TR', 'Turkey', 'europe', ['Türkiye', 'Turkiye']),
  c('AL', 'Albania', 'europe'),
  c('AM', 'Armenia', 'europe'),
  c('AZ', 'Azerbaijan', 'europe'),
  c('BA', 'Bosnia and Herzegovina', 'europe', ['Bosnia']),
  c('BY', 'Belarus', 'europe'),
  c('MD', 'Moldova', 'europe'),
  c('ME', 'Montenegro', 'europe'),
  c('MK', 'North Macedonia', 'europe', ['Macedonia']),
  c('XK', 'Kosovo', 'europe'),
  // North America
  c('US', 'United States', 'north-america', ['USA', 'U.S.', 'U.S.A.', 'United States of America', 'US']),
  c('CA', 'Canada', 'north-america'),
  // Latin America
  c('MX', 'Mexico', 'latin-america', ['México']),
  c('BR', 'Brazil', 'latin-america', ['Brasil']),
  c('AR', 'Argentina', 'latin-america'),
  c('CL', 'Chile', 'latin-america'),
  c('CO', 'Colombia', 'latin-america'),
  c('PE', 'Peru', 'latin-america', ['Perú']),
  c('UY', 'Uruguay', 'latin-america'),
  c('CR', 'Costa Rica', 'latin-america'),
  c('BO', 'Bolivia', 'latin-america'),
  c('CU', 'Cuba', 'latin-america'),
  c('DO', 'Dominican Republic', 'latin-america'),
  c('EC', 'Ecuador', 'latin-america'),
  c('GT', 'Guatemala', 'latin-america'),
  c('HN', 'Honduras', 'latin-america'),
  c('JM', 'Jamaica', 'latin-america'),
  c('NI', 'Nicaragua', 'latin-america'),
  c('PA', 'Panama', 'latin-america', ['Panamá']),
  c('PR', 'Puerto Rico', 'latin-america'),
  c('PY', 'Paraguay', 'latin-america'),
  c('SV', 'El Salvador', 'latin-america'),
  c('TT', 'Trinidad and Tobago', 'latin-america'),
  c('VE', 'Venezuela', 'latin-america'),
  // Asia-Pacific
  c('IN', 'India', 'asia-pacific', ['Bharat']),
  c('PK', 'Pakistan', 'asia-pacific'),
  c('BD', 'Bangladesh', 'asia-pacific'),
  c('LK', 'Sri Lanka', 'asia-pacific'),
  c('NP', 'Nepal', 'asia-pacific'),
  c('CN', 'China', 'asia-pacific'),
  c('JP', 'Japan', 'asia-pacific'),
  c('KR', 'South Korea', 'asia-pacific', ['Korea', 'Republic of Korea']),
  c('SG', 'Singapore', 'asia-pacific'),
  c('MY', 'Malaysia', 'asia-pacific'),
  c('ID', 'Indonesia', 'asia-pacific'),
  c('PH', 'Philippines', 'asia-pacific'),
  c('TH', 'Thailand', 'asia-pacific'),
  c('VN', 'Vietnam', 'asia-pacific', ['Viet Nam']),
  c('HK', 'Hong Kong', 'asia-pacific'),
  c('TW', 'Taiwan', 'asia-pacific'),
  c('AU', 'Australia', 'asia-pacific'),
  c('NZ', 'New Zealand', 'asia-pacific'),
  c('KH', 'Cambodia', 'asia-pacific'),
  c('KZ', 'Kazakhstan', 'asia-pacific'),
  c('MM', 'Myanmar', 'asia-pacific'),
  c('MN', 'Mongolia', 'asia-pacific'),
  c('UZ', 'Uzbekistan', 'asia-pacific'),
  // Middle East
  c('AE', 'United Arab Emirates', 'middle-east', ['UAE', 'Emirates']),
  c('SA', 'Saudi Arabia', 'middle-east', ['KSA']),
  c('QA', 'Qatar', 'middle-east'),
  c('IL', 'Israel', 'middle-east'),
  c('EG', 'Egypt', 'middle-east'),
  c('BH', 'Bahrain', 'middle-east'),
  c('IQ', 'Iraq', 'middle-east'),
  c('KW', 'Kuwait', 'middle-east'),
  c('LB', 'Lebanon', 'middle-east'),
  c('OM', 'Oman', 'middle-east'),
  // Africa
  c('ZA', 'South Africa', 'africa'),
  c('NG', 'Nigeria', 'africa'),
  c('KE', 'Kenya', 'africa'),
  c('GH', 'Ghana', 'africa'),
  c('MA', 'Morocco', 'africa'),
  c('CM', 'Cameroon', 'africa'),
  c('DZ', 'Algeria', 'africa'),
  c('ET', 'Ethiopia', 'africa'),
  c('RW', 'Rwanda', 'africa'),
  c('SN', 'Senegal', 'africa'),
  c('TN', 'Tunisia', 'africa'),
  c('TZ', 'Tanzania', 'africa'),
  c('UG', 'Uganda', 'africa'),
  c('ZM', 'Zambia', 'africa'),
  c('ZW', 'Zimbabwe', 'africa'),
];

/** Major cities -> country code. Enough to place a CV that gives only a city ("Pune" or "Munich"). */
export const CITIES: Readonly<Record<string, string>> = {
  Berlin: 'DE', Munich: 'DE', München: 'DE', Hamburg: 'DE', Frankfurt: 'DE', Cologne: 'DE', Köln: 'DE',
  Stuttgart: 'DE', Düsseldorf: 'DE', Dusseldorf: 'DE', Leipzig: 'DE', Dresden: 'DE', Hanover: 'DE', Hannover: 'DE',
  Nuremberg: 'DE', Nürnberg: 'DE', Bonn: 'DE', Karlsruhe: 'DE',
  Amsterdam: 'NL', Rotterdam: 'NL', Utrecht: 'NL', Eindhoven: 'NL', 'The Hague': 'NL', 'Den Haag': 'NL',
  Paris: 'FR', Lyon: 'FR', Marseille: 'FR', Toulouse: 'FR', Nantes: 'FR', Lille: 'FR', Bordeaux: 'FR',
  Madrid: 'ES', Barcelona: 'ES', Valencia: 'ES', Seville: 'ES', Malaga: 'ES', Málaga: 'ES',
  Milan: 'IT', Milano: 'IT', Rome: 'IT', Roma: 'IT', Turin: 'IT', Naples: 'IT', Bologna: 'IT',
  Lisbon: 'PT', Lisboa: 'PT', Porto: 'PT', Brussels: 'BE', Antwerp: 'BE', Ghent: 'BE', Vienna: 'AT', Wien: 'AT',
  Graz: 'AT', Zurich: 'CH', Zürich: 'CH', Geneva: 'CH', Basel: 'CH', Bern: 'CH', Lausanne: 'CH', Dublin: 'IE', Cork: 'IE',
  London: 'GB', Manchester: 'GB', Birmingham: 'GB', Edinburgh: 'GB', Glasgow: 'GB', Bristol: 'GB', Leeds: 'GB',
  Cambridge: 'GB', Oxford: 'GB', Belfast: 'GB', Copenhagen: 'DK', Aarhus: 'DK', Stockholm: 'SE', Gothenburg: 'SE',
  Malmö: 'SE', Malmo: 'SE', Oslo: 'NO', Bergen: 'NO', Helsinki: 'FI', Espoo: 'FI', Tampere: 'FI', Warsaw: 'PL',
  Krakow: 'PL', Kraków: 'PL', Wroclaw: 'PL', Wrocław: 'PL', Gdansk: 'PL', Poznan: 'PL', Prague: 'CZ', Brno: 'CZ',
  Budapest: 'HU', Bucharest: 'RO', 'Cluj-Napoca': 'RO', Sofia: 'BG', Athens: 'GR', Zagreb: 'HR', Ljubljana: 'SI',
  Tallinn: 'EE', Riga: 'LV', Vilnius: 'LT', Belgrade: 'RS', Kyiv: 'UA', Kiev: 'UA', Lviv: 'UA', Istanbul: 'TR',
  Ankara: 'TR', Luxembourg: 'LU', Valletta: 'MT', Limassol: 'CY', Reykjavik: 'IS', Reykjavík: 'IS', Göteborg: 'SE', Yerevan: 'AM',
  Tirana: 'AL', Sarajevo: 'BA', Skopje: 'MK',
  'New York': 'US', 'San Francisco': 'US', 'Los Angeles': 'US', Seattle: 'US', Boston: 'US', Chicago: 'US',
  Austin: 'US', Denver: 'US', Atlanta: 'US', Miami: 'US', Dallas: 'US', Houston: 'US', 'Washington, DC': 'US',
  'San Diego': 'US', 'San Jose': 'US', Portland: 'US', Phoenix: 'US', Philadelphia: 'US',
  Toronto: 'CA', Vancouver: 'CA', Montreal: 'CA', Montréal: 'CA', Ottawa: 'CA', Calgary: 'CA',
  'Mexico City': 'MX', Guadalajara: 'MX', 'São Paulo': 'BR', 'Sao Paulo': 'BR', 'Rio de Janeiro': 'BR',
  'Buenos Aires': 'AR', Santiago: 'CL', Bogotá: 'CO', Bogota: 'CO', Medellín: 'CO', Medellin: 'CO', Lima: 'PE',
  Montevideo: 'UY', 'Santo Domingo': 'DO', Quito: 'EC', 'Guatemala City': 'GT', 'Panama City': 'PA',
  Bangalore: 'IN', Bengaluru: 'IN', Mumbai: 'IN', Pune: 'IN', Hyderabad: 'IN', Chennai: 'IN', Delhi: 'IN',
  'New Delhi': 'IN', Noida: 'IN', Gurgaon: 'IN', Gurugram: 'IN', Kolkata: 'IN', Ahmedabad: 'IN', Jaipur: 'IN',
  Chandigarh: 'IN', Kochi: 'IN', Indore: 'IN', Karachi: 'PK', Lahore: 'PK', Islamabad: 'PK', Dhaka: 'BD',
  Colombo: 'LK', Kathmandu: 'NP', Beijing: 'CN', Shanghai: 'CN', Shenzhen: 'CN', Tokyo: 'JP', Osaka: 'JP',
  Seoul: 'KR', 'Kuala Lumpur': 'MY', Jakarta: 'ID', Manila: 'PH', Bangkok: 'TH', 'Ho Chi Minh City': 'VN',
  Hanoi: 'VN', Taipei: 'TW', Sydney: 'AU', Melbourne: 'AU', Brisbane: 'AU', Perth: 'AU', Auckland: 'NZ',
  Wellington: 'NZ', Dubai: 'AE', 'Abu Dhabi': 'AE', Riyadh: 'SA', Jeddah: 'SA', Doha: 'QA', 'Tel Aviv': 'IL',
  Cairo: 'EG', 'Cape Town': 'ZA', Johannesburg: 'ZA', Lagos: 'NG', Nairobi: 'KE', Accra: 'GH', Casablanca: 'MA',
};

/** Words in a remote posting's location that open it to a whole region or to everyone. */
export const REGION_WORDS: ReadonlyArray<[RegExp, Region[] | 'anywhere']> = [
  [/\b(worldwide|anywhere|global|globally|world ?wide|any location|all countries)\b/i, 'anywhere'],
  [/\b(emea)\b/i, ['europe', 'middle-east', 'africa']],
  [/\b(europe|european|eu|eea|cet|cest|gmt|western europe|eastern europe)\b/i, ['europe']],
  [/\b(americas)\b/i, ['north-america', 'latin-america']],
  [/\b(north america|na)\b/i, ['north-america']],
  [/\b(latam|latin america|south america|central america)\b/i, ['latin-america']],
  [/\b(apac|asia|asia[- ]pacific|oceania)\b/i, ['asia-pacific']],
  [/\b(middle east|mena|gulf|gcc)\b/i, ['middle-east']],
  [/\b(africa)\b/i, ['africa']],
];

/** Names for a few countries together, as postings use them. */
export const COUNTRY_GROUPS: ReadonlyArray<[RegExp, readonly string[]]> = [
  [/\b(ANZ)\b/, ['AU', 'NZ']],
  [/\b(DACH)\b/i, ['DE', 'AT', 'CH']],
  [/\b(Benelux)\b/i, ['BE', 'NL', 'LU']],
  [/\b(Nordics|Nordic countries)\b/i, ['DK', 'SE', 'NO', 'FI', 'IS']],
];

/**
 * US states in a location ("Centennial, CO", "Field - New Jersey"). Left out because they mean something else more
 * often: Georgia (the country), and the codes IN and DE (India, Germany).
 */
export const US_STATE =
  /\b(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b|, ?(AL|AK|AZ|AR|CA|CO|CT|FL|GA|HI|ID|IL|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/;

const byCode = new Map(COUNTRIES.map((country) => [country.code, country]));

export function countryByCode(code: string): Country | undefined {
  return byCode.get(code);
}

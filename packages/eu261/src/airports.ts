// EU/EEA airport IATA codes
// Flights departing from these airports are always covered by EU261
export const EU_AIRPORTS = new Set([
  // Germany
  "FRA","MUC","BER","DUS","HAM","STR","CGN","HAJ","NUE","LEJ",
  // France
  "CDG","ORY","LYS","MRS","NCE","TLS","BOD","NTE","LIL","MPL",
  // Spain
  "MAD","BCN","PMI","AGP","ALC","LPA","TFN","SVQ","VLC","BIO",
  // Italy
  "FCO","MXP","LIN","VCE","NAP","CTA","BGY","PMO","BLQ","TRN",
  // Netherlands
  "AMS","RTM","EIN","MST",
  // Belgium
  "BRU","CRL","LGG","ANR",
  // Portugal
  "LIS","OPO","FAO","PDL","FNC",
  // Scandinavia
  "CPH","OSL","ARN","HEL","GOT","BGO","TRD","AAR","TMP",
  // Austria / Switzerland
  "VIE","ZRH","GVA","BSL","SZG","INN",
  // Poland
  "WAW","KRK","WRO","GDN","KTW","POZ",
  // Czech / Slovakia / Hungary
  "PRG","BTS","BUD","DEB",
  // Greece
  "ATH","SKG","HER","RHO","CFU","CHQ","JMK","JSI",
  // Ireland
  "DUB","ORK","SNN",
  // Other EU
  "LUX","RIX","TLL","VNO","SOF","OTP","BEG","ZAG","LJU","SKP",
  "TIA","SJJ","TGD","PRN","BTS","VAR","BOJ",
])

// EU-registered carriers (ICAO prefixes)
export const EU_CARRIERS = new Set([
  "LH","LX","OS","SN","AF","KL","IB","VY","VU","FR","U2","EW",
  "EI","SK","AY","LO","OK","FB","RO","OU","JP","A3","TP","LG",
  "BT","W6","4U","HV","PC","TK",
])

export const UK_AIRPORTS = new Set([
  "LHR","LGW","MAN","STN","LTN","LCY","BHX","EDI","GLA","BRS",
  "NCL","LBA","ABZ","BFS","EMA","CWL","INV",
])

export function isEuDeparture(iata: string): boolean {
  return EU_AIRPORTS.has(iata.toUpperCase())
}

export function isUkDeparture(iata: string): boolean {
  return UK_AIRPORTS.has(iata.toUpperCase())
}

export function isEuCarrier(iataCarrier: string): boolean {
  return EU_CARRIERS.has(iataCarrier.toUpperCase())
}

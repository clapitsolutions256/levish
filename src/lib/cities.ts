/**
 * Customers type their city however they like ("Karachi", "karchi", "کراچی", "DHA phase 1 Karachi").
 * cityGroup() files each spelling under one name, so a city filter finds all of that city's orders.
 */

// Checked in order; the first city whose spelling matches wins. `contains` spellings also match
// inside a longer entry ("Karachi malir Pakistan"), so they are kept to names that can't be part of another place.
const CITIES: { name: string; exact?: string[]; contains?: string[] }[] = [
  { name: "Karachi", contains: ["karachi", "karchi", "کراچی"], exact: ["khi"] },
  { name: "Lahore", contains: ["lahore", "lah0re", "لاہور"], exact: ["lahur", "lahor", "lhr"] },
  { name: "Islamabad", contains: ["islamabad", "islambad", "islmabad"], exact: ["isb"] },
  { name: "Rawalpindi", contains: ["rawalpindi", "rawapindi"], exact: ["pindi", "rwp"] },
  { name: "Faisalabad", exact: ["faisalabad", "fasilabad", "fasalabad", "feslabad", "faislabad", "fsd"] },
  { name: "Sialkot", exact: ["sialkot", "sailkot", "سیالکوٹ"] },
  { name: "Gujranwala", exact: ["gujranwala", "gujranwal", "grw"] },
  { name: "Gujrat", exact: ["gujrat", "gujraat", "گجرات"] },
  { name: "Peshawar", exact: ["peshawar", "pawashar", "pesahwar", "پشاور"] },
  { name: "Multan", exact: ["multan", "ملتان"] },
  { name: "Wah Cantt", exact: ["wah cantt", "wah cant", "wahcantt", "wah"] },
  { name: "Mingora", contains: ["mingora"] },
  { name: "Mirpur AJK", exact: ["mirpur azad kashmir", "mirpur ajk", "mirpur"] },
  { name: "Muzaffarabad", exact: ["muzaffarabad", "muzffarabad", "muzafarabad"] },
  { name: "Dera Ismail Khan", exact: ["dera ismail khan", "dera ismail khan kpk", "d i khan", "di khan", "dikhan"] },
  { name: "Dera Ghazi Khan", exact: ["dera ghazi khan", "dg khan", "d g khan"] },
  { name: "Khanpur", exact: ["khanpur", "khan pur"], contains: ["khan pur zila"] },
  { name: "Rahim Yar Khan", exact: ["rahim yar khan", "rahimyar khan", "ryk"] },
  { name: "Shahkot", exact: ["shahkot", "shakoot"] },
  { name: "Kot Momin", contains: ["kotmomin", "kotmomoin", "kot momin"] },
  { name: "Talagang", exact: ["talagang", "talagng"] },
  { name: "Hyderabad", exact: ["hyderabad", "hyd"] },
  { name: "Quetta", exact: ["quetta"] },
  { name: "Abbottabad", exact: ["abbottabad", "abbotabad", "abtabad"] },
];

/** Lower case, single spaces, no punctuation; Urdu letters kept. */
function clean(city: string) {
  return city
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function titleCase(text: string) {
  return text.replace(/\S+/g, (word) => word.charAt(0).toUpperCase() + word.slice(1));
}

/** The one name an order's city is filed under, e.g. "karchi" and "کراچی" both give "Karachi". */
export function cityGroup(city?: string | null) {
  const text = clean(city ?? "");
  if (!text) return "No city";
  const words = ` ${text} `;
  for (const known of CITIES) {
    if (known.exact?.includes(text)) return known.name;
    if (known.contains?.some((spelling) => words.includes(` ${spelling} `) || text === spelling)) return known.name;
  }
  return titleCase(text);
}

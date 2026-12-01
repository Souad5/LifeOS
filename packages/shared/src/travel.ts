import { z } from "zod";

export const BD_DISTRICTS = [
  { code: "bagerhat", name: "Bagerhat" },
  { code: "bandarban", name: "Bandarban" },
  { code: "barguna", name: "Barguna" },
  { code: "barisal", name: "Barisal" },
  { code: "bhola", name: "Bhola" },
  { code: "bogra", name: "Bogra" },
  { code: "brahamanbaria", name: "Brahamanbaria" },
  { code: "chandpur", name: "Chandpur" },
  { code: "chittagong", name: "Chittagong" },
  { code: "chuadanga", name: "Chuadanga" },
  { code: "comilla", name: "Comilla" },
  { code: "coxs-bazar", name: "Cox's Bazar" },
  { code: "dhaka", name: "Dhaka" },
  { code: "dinajpur", name: "Dinajpur" },
  { code: "faridpur", name: "Faridpur" },
  { code: "feni", name: "Feni" },
  { code: "gaibandha", name: "Gaibandha" },
  { code: "gazipur", name: "Gazipur" },
  { code: "gopalganj", name: "Gopalganj" },
  { code: "habiganj", name: "Habiganj" },
  { code: "jamalpur", name: "Jamalpur" },
  { code: "jessore", name: "Jessore" },
  { code: "jhalokati", name: "Jhalokati" },
  { code: "jhenaidah", name: "Jhenaidah" },
  { code: "joypurhat", name: "Joypurhat" },
  { code: "khagrachhari", name: "Khagrachhari" },
  { code: "khulna", name: "Khulna" },
  { code: "kishoreganj", name: "Kishoreganj" },
  { code: "kurigram", name: "Kurigram" },
  { code: "kushtia", name: "Kushtia" },
  { code: "lakshmipur", name: "Lakshmipur" },
  { code: "lalmonirhat", name: "Lalmonirhat" },
  { code: "madaripur", name: "Madaripur" },
  { code: "magura", name: "Magura" },
  { code: "manikganj", name: "Manikganj" },
  { code: "maulvibazar", name: "Maulvibazar" },
  { code: "meherpur", name: "Meherpur" },
  { code: "munshiganj", name: "Munshiganj" },
  { code: "mymensingh", name: "Mymensingh" },
  { code: "naogaon", name: "Naogaon" },
  { code: "narail", name: "Narail" },
  { code: "narayanganj", name: "Narayanganj" },
  { code: "narsingdi", name: "Narsingdi" },
  { code: "natore", name: "Natore" },
  { code: "nawabganj", name: "Nawabganj" },
  { code: "netrakona", name: "Netrakona" },
  { code: "nilphamari", name: "Nilphamari" },
  { code: "noakhali", name: "Noakhali" },
  { code: "pabna", name: "Pabna" },
  { code: "panchagarh", name: "Panchagarh" },
  { code: "patuakhali", name: "Patuakhali" },
  { code: "pirojpur", name: "Pirojpur" },
  { code: "rajbari", name: "Rajbari" },
  { code: "rajshahi", name: "Rajshahi" },
  { code: "rangamati", name: "Rangamati" },
  { code: "rangpur", name: "Rangpur" },
  { code: "satkhira", name: "Satkhira" },
  { code: "shariatpur", name: "Shariatpur" },
  { code: "sherpur", name: "Sherpur" },
  { code: "sirajganj", name: "Sirajganj" },
  { code: "sunamganj", name: "Sunamganj" },
  { code: "sylhet", name: "Sylhet" },
  { code: "tangail", name: "Tangail" },
  { code: "thakurgaon", name: "Thakurgaon" },
] as const;

/** The eight divisions, with the codes of the districts in each. */
export const BD_DIVISIONS = [
  { name: "Barishal", codes: ["barguna", "barisal", "bhola", "jhalokati", "patuakhali", "pirojpur"] },
  { name: "Chattogram", codes: ["bandarban", "brahamanbaria", "chandpur", "chittagong", "comilla", "coxs-bazar", "feni", "khagrachhari", "lakshmipur", "noakhali", "rangamati"] },
  { name: "Dhaka", codes: ["dhaka", "faridpur", "gazipur", "gopalganj", "kishoreganj", "madaripur", "manikganj", "munshiganj", "narayanganj", "narsingdi", "rajbari", "shariatpur", "tangail"] },
  { name: "Khulna", codes: ["bagerhat", "chuadanga", "jessore", "jhenaidah", "khulna", "kushtia", "magura", "meherpur", "narail", "satkhira"] },
  { name: "Mymensingh", codes: ["jamalpur", "mymensingh", "netrakona", "sherpur"] },
  { name: "Rajshahi", codes: ["bogra", "joypurhat", "naogaon", "natore", "nawabganj", "pabna", "rajshahi", "sirajganj"] },
  { name: "Rangpur", codes: ["dinajpur", "gaibandha", "kurigram", "lalmonirhat", "nilphamari", "panchagarh", "rangpur", "thakurgaon"] },
  { name: "Sylhet", codes: ["habiganj", "maulvibazar", "sunamganj", "sylhet"] },
] as const;

export type BdDistrictCode = (typeof BD_DISTRICTS)[number]["code"];
export const BD_DISTRICT_CODES: readonly string[] = BD_DISTRICTS.map((d) => d.code);

export type VisitedDistrictsDto = { codes: string[] };

export const districtCodeParamSchema = z
  .string()
  .refine((c) => BD_DISTRICT_CODES.includes(c), { message: "Unknown district" });

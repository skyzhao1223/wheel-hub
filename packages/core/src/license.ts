/** Result of reading a license file that GitHub could not classify. */
export interface LicenseDetection {
  /** SPDX id (or LicenseRef-*) when exactly one license is recognised and no extra restriction is seen. */
  spdx: string | null;
  /** Every license whose wording was found, for "check it yourself" messages. */
  candidates: string[];
  /** True when wording that narrows the base license was found. */
  restricted: boolean;
  /** True when the file says that some directories or files are under another license (open core). */
  partial: boolean;
}

// Licenses whose name must appear near the top. Their bodies quote each other
// (GPL-3.0 mentions the AGPL, for example), so matching anywhere is unsafe.
const TITLES: [RegExp, string][] = [
  [/gnu affero general public license/, "AGPL-3.0"],
  [/gnu (lesser|library) general public license.{0,75}version 3/, "LGPL-3.0"],
  [/gnu (lesser|library) general public license.{0,75}version 2\.1/, "LGPL-2.1"],
  [/gnu (lesser|library) general public license.{0,75}version 2(?!\.)/, "LGPL-2.0"],
  [/gnu general public license.{0,75}version 3/, "GPL-3.0"],
  [/gnu general public license.{0,75}version 2/, "GPL-2.0"],
  [/mozilla public license,? (version|v\.?) ?2\.0/, "MPL-2.0"],
  [/eclipse public license ?-? ?(version|v\.?) ?2\.0/, "EPL-2.0"],
  [/business source license/, "BUSL-1.1"],
  [/server side public license/, "SSPL-1.0"],
  [/microsoft public license/, "MS-PL"],
  [/elastic license 2\.0|elastic license v2|elastic license.{0,5}url:/, "Elastic-2.0"],
  [/functional source license/, "LicenseRef-FSL"],
  [/sustainable use license/, "LicenseRef-Sustainable-Use"],
  [/polyform noncommercial/, "PolyForm-Noncommercial-1.0.0"],
  [/polyform small business/, "PolyForm-Small-Business-1.0.0"],
  [/polyform shield/, "LicenseRef-PolyForm-Shield"],
  [/attribution-noncommercial-sharealike|cc[ -]by-nc-sa/, "CC-BY-NC-SA-4.0"],
  [/attribution-noncommercial-noderiv|cc[ -]by-nc-nd/, "CC-BY-NC-ND-4.0"],
  [/attribution-noncommercial|cc[ -]by-nc\b(?!-)/, "CC-BY-NC-4.0"],
  [/attribution-sharealike|cc[ -]by-sa/, "CC-BY-SA-4.0"],
  [/creative commons attribution [1-4]\.[05]|\battribution [1-4]\.[05] (international|unported|generic)|cc[ -]by[ -][1-4]\.0/, "CC-BY-4.0"],
  [/cc0 1\.0 universal/, "CC0-1.0"],
];

// Licenses recognised by their operative wording. Where it stands is checked separately.
const BODIES: [RegExp, string][] = [
  // The whole grant up to the warranty, so that a condition slipped in between is noticed.
  [/permission is hereby granted,? free of charge,? to any person obtaining a copy of this software and associated documentation files?.{0,40}to deal in the software without restriction,.{0,260}subject to the following conditions ?[:;.]?( \W?\w?[.)])? ?the above copyright notices? and this permission notices?.{0,60}shall be included in( all)? copies or substantial portions of the software ?[.:]?( \W?\w?[.)])? ?(except as contained in this notice.{0,300}authori[sz]ation[^.]{0,80}\. ?)?(the|this) software is provided/, "MIT"],
  [/permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files.{0,40}to deal in the software without restriction,.{0,200}to do so\. the software is provided/, "MIT-0"],
  [/any person obtaining a copy of this software and associated documentation files?.{0,40}to deal with the software without restriction.{0,500}redistributions of source code/, "NCSA"],
  [/apache license,?( version)? 2\.0(?!.{0,60}january 2004)|apache license ?,?( version 2\.0,?)? january 2004.{0,80}terms and conditions( for use, reproduction, and distribution)?[ :.]{0,3}1\. definitions/, "Apache-2.0"],
  // Many licenses open with the ISC grant and then ask for something else, so all of it must be there.
  [/permission to use, copy, modify, and ?(\/ ?or)? distribute this software for any purpose,? with or without fee is hereby granted, ?provided that the (above )?(copyright )?notices? and this permission notices? appear in all copies\.?[^a-z]{0,6}the software is provided \W?as is\W? and .{1,120}disclaims? all warranties/, "ISC"],
  [/permission to use, copy, modify, and ?(\/ ?or)? distribute this software for any purpose,? with or without fee is hereby granted\. ?the software is provided \W?as is\W? and .{1,120}disclaims? all warranties/, "0BSD"],
  [/permission to use, copy, modify, and distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies\. the software is provided \W?as is\W?, without warranty of any kind.{0,500}except as contained in this notice, the name of a copyright holder shall not be used in advertising/, "curl"],
  [/this is free and unencumbered software released into the public domain/, "Unlicense"],
  [/this software is provided 'as-is', without any express or implied warranty.{0,900}altered source versions must be plainly marked as such/, "Zlib"],
  [/boost software license - version 1\.0/, "BSL-1.0"],
  [/everyone is permitted to copy and distribute verbatim or modified copies of this license document, and changing it is allowed/, "WTFPL"],
];

const RESTRICTION =
  /commons clause|additional (conditions|restrictions)|following amendments|\bcustom (apache|mit|bsd)\b|modified version of the (apache|mit)|non-?commercial (use|purposes)|may not be used for commercial|commercial (use|license).{0,60}(requires?|must|contact|prohibited|not (allowed|permitted))|enterprise (edition|license)|\b(forwards?|later|newer|since|onwards?)\b.{0,60}all rights reserved/;

/** Wording that contradicts any open license, including the GPL family. */
const FORBIDDEN =
  /commercial (use|usage|purposes?)( of [^.]{1,40})? (is |are )?(strictly |expressly )?(prohibited|forbidden|disallowed|not (allowed|permitted))|(for|to) (personal|non-?commercial|educational|research)( and (personal|non-?commercial|educational|research))? (use|purposes) only|no commercial use|may not be used (for|in) (any )?commercial|not permitted to use [^.]{1,60} (for|in) [^.]{0,30}commercial|(不得|禁止|严禁|不可|不允许|勿)[^。.;；]{0,40}(商业|商用|盈利|营利)|非商业(性)?(使用|用途)|使用限制|限制条款|redistribution of [^.]{1,60} is (strictly )?prohibited|\[modified\]/;

/** "Portions of this software are licensed as follows": the base license covers only part of the repository. */
const PARTIAL =
  /portions of (this|the) [^.]{1,60}(is|are) licensed (as follows|under)|variously licensed|(outside|inside|within|under|in|except)( of)?( for)? [^.]{0,80}(directory|directories|folders?)\b.{0,160}licen[sc]ed under|except (for )?(the|those) (paths|files|folders|directories) (listed|under|in)\b/;

const BSD = /redistribution and use( of this software)? in source and binary forms.{0,160}provided that the following conditions/;

/** CPython and its backports: the license comes after a long history of owners, and older licenses follow it. */
const PSF = /^(license )?(a\. )?(history of the software|python software foundation license version 2)/;

/** Usual openings that do apply to the whole project. */
const WHOLE =
  /\b(all|unless otherwise \w+,?|except (where|as) (otherwise )?(noted|stated|specified)( otherwise)?,?)( of)?( the| other)? (source )?(code|files|materials?|contents?|software|parts of this software)( (in|within|of|from) (the |this )?[\w.-]+( (source |software )?(repository|repo|project|package|distribution))?)?( except as documented below| (is|are))|\bunless (otherwise (noted|stated|specified)|you (have|are|received|obtain))|this product includes software developed (by|at) [^.]*\.|except as documented below/g;

/** Words that make the license which follows apply to something else. Naming the original work is fine. */
const ELSEWHERE =
  /third[- ]part(y|ies)|\brespective (source )?files\b|\b(portions?|parts?|most|pieces) of [^.]{0,80}(licen[sc]|under|copied|taken)|\b(some|certain|several|individual|following|these|other) (parts?|portions?|pieces|files?|components?|librar(y|ies)|software|packages?|works?|code)\b|\b(does|do) not (cover|apply)|\bexcept\b|\bunless\b|\bcovers? (only|the)\b|contributions? (from|after|before) [^.]{0,80} (is|are) licen|\b(two|2|three|3|several|multiple|dual|different|various) (separate |different |open source |software )*licen[sc]|\b(includes?|contains?|bundles?|incorporates?) (the |some |code|software|files|parts|portions|source|a |an |modified)|\b(examples?|materials?|documentation|docs|images?|artwork|fonts?|icons?|data|datasets?|models?|weights|contents?|text|assets) (is|are|from|in|for)\b|\b(code|source|files|scripts?) (from|in|inside|under)\b|\bfiles: |\bnotices?\b.{0,20}\bfor\b|\brider\b|\bmodified (mit|apache|bsd|a?gpl|isc|gnu)\b|\bmodified\s*$|\bbased on\s*$|\bcomponent (copyright|licen[sc]e)\b|\beverything (that is )?in\b|\bdiffers?\b|\bend[- ]user licen[sc]e|\beula\b|\bnot (yet )?valid\b|\bappl(y|ies|ied) (to )?only\b|\bonly (apply|applies|to)\b|\buses? (a |the )?(modified )?(version|copy|fork) of\b|\bsubject to your compliance\b/;

const FAMILIES: [RegExp, RegExp][] = [
  [/\bmit\b/, /^MIT/],
  [/\bapache\b/, /^Apache/],
  [/\bbsd\b/, /^0?BSD/],
  [/\b[al]?gpl|general public licen[sc]e/, /GPL/],
  [/\bmpl\b|mozilla public/, /^MPL/],
  [/creative commons|\bcc[ -]by/, /^CC/],
];
/** Finds "licensed under X" about another family, as in "the library is MIT and the compiler is AGPL". */
const CHOICE = /\beither\b|\bany of\b|\bdual|\bbi-licen|\boption\b|\bchoose\b|\bchoice\b/;
const namesAnother = (s: string, id: string) =>
  [...s.matchAll(/(?:licen[sc]ed|released|available|distributed|published|provided|covered)(?: separately)? (?:under|by|using) (.{3,60})/g)].some(([, what]) => FAMILIES.some(([re, own]) => re.test(what) && !own.test(id))) && !CHOICE.test(s);

/** A copyright line, a rule or an empty line: normal before a license, however many there are. */
const NOTICE_LINE = /^[\W\d]*((portions |all )?(copyright(?! notices? and (this|the) permission)|\(c\)|©|copr\.)|all rights reserved|authors?:|contributors?:|spdx-|$)/i;

/** More text than this before the license means that the file is about something else first. */
const PREAMBLE = 500;

const normalize = (s: string) => s.toLowerCase().replace(/[*#=_>`"“”]+/g, " ").replace(/\s+/g, " ").trim();

/** Licenses that restrict by design, so restrictive wording does not contradict them. */
const RESTRICTIVE_BY_NAME = /^(CC-BY-NC|PolyForm|LicenseRef-|BUSL|SSPL|Elastic|FSL-)/;

export function detectLicense(raw: string): LicenseDetection {
  const text = normalize(raw);
  // Copyright lines do not count when judging how far down a license stands.
  const main = normalize(raw.split("\n").filter((l) => !NOTICE_LINE.test(l)).join("\n"));
  const head = main.slice(0, 700);
  let tagged: string | null = null;

  const tags = new Set([...raw.matchAll(/SPDX-License-Identifier:\s*([^\n*]+)/g)].map((m) => m[1].trim()));
  if (tags.size === 1) {
    const id = [...tags][0].replace(/\s+WITH\s+\S+$/i, "").replace(/-(only|or-later)$/, "");
    if (/^[A-Za-z0-9.-]+$/.test(id)) tagged = id;
  }

  const titles = TITLES.filter(([re]) => re.test(head)).map(([re, id]): [RegExp, string] => {
    // Creative Commons licenses differ by version: "by-sa/3.0", "ShareAlike 3.0 Unported".
    const version = id.startsWith("CC-BY") && head.slice(head.search(re)).match(/^.{0,60}?\b([1-4]\.[05])\b/)?.[1];
    return [re, version ? id.replace("4.0", version) : id];
  });
  // The CC patterns overlap from most to least specific, so only the first counts.
  const cc = titles.find(([, id]) => id.startsWith("CC"));
  const named = titles.filter((t) => !t[1].startsWith("CC") || t === cc);
  const bodies = BODIES.filter(([re]) => re.test(text));
  if (BSD.test(text)) {
    const own = text.slice(text.search(BSD)).slice(0, 2500);
    bodies.push([BSD, /no express or implied licenses to any party's patent/.test(own) ? "BSD-3-Clause-Clear" : /all advertising materials/.test(own) ? "BSD-4-Clause" : /neither the names?|names? of .{1,120}(contributors|may (not )?be used)/.test(own) ? "BSD-3-Clause" : "BSD-2-Clause"]);
  }
  if (PSF.test(main) && /python software foundation license version 2/.test(main)) {
    return { spdx: "PSF-2.0", candidates: ["PSF-2.0", ...bodies.map(([, id]) => id)], restricted: false, partial: false };
  }
  /** The license opens the file, after at most a title and a short introduction that is about the whole project. */
  const opens = ([re, id]: [RegExp, string]) => {
    const at = main.search(re);
    if (at < 0 || at > PREAMBLE || ELSEWHERE.test(main.slice(0, at).replace(WHOLE, " "))) return false;
    const before = main.slice(0, at);
    if (FAMILIES.some(([name, own]) => name.test(before) && !own.test(id)) && !CHOICE.test(before)) return false;
    // Creative Commons for the texts, and something else for the code.
    if (id.startsWith("CC") && main.length < 1500 && FAMILIES.some(([name, own]) => name.test(main) && !own.test(id)) && !CHOICE.test(main)) return false;
    // A short file is a statement, so all of it counts; a long one holds the license text itself.
    return !namesAnother(main.length < 1500 ? main : main.slice(0, at), id);
  };
  const found = [...named, ...bodies].map(([, id]) => id);
  const title = named[0]?.[1];

  // Only the opening part decides; notices about bundled third-party code follow the license text.
  const partial = PARTIAL.test(text.slice(0, 2000));

  // An explicit SPDX tag names the license, but only while the rest of the file agrees with it.
  if (tagged) {
    const others = [...new Set(found)].filter((id) => id !== tagged);
    const limits = /^(A|L)?GPL/.test(tagged) ? /commons clause/ : RESTRICTION;
    const restricted = !RESTRICTIVE_BY_NAME.test(tagged) && (FORBIDDEN.test(text) || limits.test(text));
    return { spdx: restricted || partial || others.length ? null : tagged, candidates: [tagged, ...others], restricted, partial };
  }

  const candidates = [...new Set(found)];
  // GPL-family texts legitimately discuss commercial use and extra terms.
  const restricted =
    !(title && RESTRICTIVE_BY_NAME.test(title)) && (FORBIDDEN.test(text) || (title && /GPL/.test(title) ? /commons clause/ : RESTRICTION).test(text));
  // One named license followed by third-party notices is still that license;
  // several named together ("A, B or C, see the file header") is not decidable here.
  // A Creative Commons text beside a software license covers the content only.
  const split = !!cc && bodies.length > 0;
  const decided = split ? null : named.length === 1 ? named[0] : named.length === 0 && candidates.length === 1 ? bodies[0] : null;
  return { spdx: decided && !restricted && !partial && opens(decided) ? decided[1] : null, candidates, restricted, partial };
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { detectLicense } from "./license.js";

const GRANT =
  "Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:";
const NOTICE = "The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.";
const MIT = `${GRANT}\n\n${NOTICE}\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND`;

test("reads the SPDX tag in the Linux kernel's COPYING", () => {
  const text = "The Linux Kernel is provided under:\n\n\tSPDX-License-Identifier: GPL-2.0 WITH Linux-syscall-note\n\nBeing under the terms of";
  assert.equal(detectLicense(text).spdx, "GPL-2.0");
});

test("GPL-3.0 is not confused with the AGPL it mentions", () => {
  const text = `GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n${"x ".repeat(600)} GNU Affero General Public License`;
  assert.equal(detectLicense(text).spdx, "GPL-3.0");
});

test("extra conditions are never reported as the plain license", () => {
  const dify = detectLicense("Dify is licensed under a modified version of the Apache License, Version 2.0, with the following additional conditions:");
  assert.equal(dify.spdx, null);
  assert.ok(dify.restricted);
  assert.equal(detectLicense(`"Commons Clause" License Condition v1.0\n${MIT}`).spdx, null);
});

test("an SPDX tag does not hide wording that contradicts it", () => {
  const d = detectLicense("SPDX-License-Identifier: MIT\n\nCommercial use prohibited.");
  assert.equal(d.spdx, null);
  assert.ok(d.restricted);
  assert.equal(detectLicense(`SPDX-License-Identifier: MIT\n${MIT}`).spdx, "MIT");
  assert.equal(detectLicense("SPDX-License-Identifier: MIT\nApache License, Version 2.0").spdx, null);
  assert.equal(detectLicense("GNU GENERAL PUBLIC LICENSE Version 3\n\nFor non-commercial use only.").spdx, null);
});

test("an open-core notice is not reduced to its base license", () => {
  const ee = 'Portions of this software are licensed as follows:\n* All content that resides under the "ee/" directory of this repository, if that directory exists, is licensed under the license defined in "ee/LICENSE".\n';
  const d = detectLicense(`Copyright (c) 2026 X\n\n${ee}\n${MIT}`);
  assert.equal(d.spdx, null);
  assert.ok(d.partial);
  assert.deepEqual(d.candidates, ["MIT"]);
  assert.equal(detectLicense('Outside of the top-level "enterprise" directory, source code is licensed under the GNU Affero General Public License').spdx, null);
  // Third-party notices after the license text do not change it.
  assert.equal(detectLicense(`${MIT}${" x".repeat(1200)} files in the vendor directory are licensed under BSD`).spdx, "MIT");
});

test("mixed licenses stay undecided but list what was found", () => {
  const d = detectLicense(`${MIT}\n\nApache License, Version 2.0`);
  assert.equal(d.spdx, null);
  assert.deepEqual(d.candidates.sort(), ["Apache-2.0", "MIT"]);
});

test("a notice naming several licenses is not reduced to the first one", () => {
  const d = detectLicense('covered by a triple license under the "GNU Affero General Public License v3.0 only", "the Server Side Public License, v 1", and the "Elastic License 2.0"');
  assert.equal(d.spdx, null);
  assert.ok(d.candidates.length >= 3);
});

test("plain MIT and unknown text", () => {
  assert.equal(detectLicense(`Copyright (c) 2020 Someone\n${MIT}`).spdx, "MIT");
  assert.deepEqual(detectLicense("All rights reserved."), { spdx: null, candidates: [], restricted: false, partial: false });
});

test("wording deep in the file or about other parts does not name the license", () => {
  const isc = "Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted.";
  // Another license comes first; the known one is only a bundled notice.
  assert.equal(detectLicense(`ACME LICENSE AGREEMENT\n${"You accept these terms before use. ".repeat(30)}\n${isc}`).spdx, null);
  assert.equal(detectLicense(`This product includes third-party components:\n${MIT}`).spdx, null);
  assert.equal(detectLicense(`The files in this repository are free, except for those under extras/.\n${MIT}`).spdx, null);
  assert.equal(detectLicense(`This repository uses two separate licenses.\n${MIT}`).spdx, null);
  const psf = `A. HISTORY OF THE SOFTWARE\n${"Python was created in the early 1990s. ".repeat(40)}\nPYTHON SOFTWARE FOUNDATION LICENSE VERSION 2\n${isc}`;
  assert.equal(detectLicense(psf).spdx, "PSF-2.0");
});

test("borrowed wording, riders and split licenses are not reported as the plain license", () => {
  assert.equal(detectLicense("Lab License\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files, to use it for research after registration").spdx, null);
  assert.equal(detectLicense(`MIT License (with Example Rider)\n${MIT}`).spdx, null);
  const saas = "You may not offer the Software to third parties as a hosted service.";
  assert.equal(detectLicense(`Some License Agreement\n${GRANT}\n${NOTICE}\n${saas}\nTHE SOFTWARE IS PROVIDED "AS IS"`).spdx, null);
  assert.equal(detectLicense("Lab License 1.0 differs from the Apache License 2.0 in the scope of the trademark grant.").spdx, null);
  assert.equal(detectLicense("The library is released under the MIT license. The compiler is released under the GNU Affero General Public License, version 3.").spdx, null);
  assert.equal(detectLicense("This work is licensed under the Attribution-ShareAlike 3.0 Unported License.").spdx, "CC-BY-SA-3.0");
});

test("a restriction added to a named license is noticed", () => {
  const mpl = "Mozilla Public License Version 2.0";
  assert.equal(detectLicense(`${mpl}\nYou are not permitted to use this Source Code Form for any commercial purpose.`).spdx, null);
  assert.equal(detectLicense(`${MIT}\n特殊使用限制条款: 不得用于商业用途`).spdx, null);
  assert.equal(detectLicense(`${mpl}\n* Redistribution of a stand alone version is strictly prohibited`).spdx, null);
});

test("only the complete ISC grant is ISC", () => {
  const grant = "Permission to use, copy, modify, and distribute this software for any purpose with or without fee is hereby granted";
  const kept = "provided that the above copyright notice and this permission notice appear in all copies.";
  const disclaims = 'THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES';
  assert.equal(detectLicense(`${grant}, ${kept}\n${disclaims}`).spdx, "ISC");
  assert.equal(detectLicense(`${grant}, ${kept.replace("above ", "above\n")}\n${disclaims}`).spdx, "ISC");
  assert.equal(detectLicense(`${grant}.\n${disclaims}`).spdx, "0BSD");
  assert.equal(detectLicense(`COPYRIGHT AND PERMISSION NOTICE\n${grant}, ${kept}\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.\nExcept as contained in this notice, the name of a copyright holder shall not be used in advertising`).spdx, "curl");
  assert.equal(detectLicense(`${grant}, ${kept} You cannot use it for X. ${disclaims}`).spdx, null);
});

test("many copyright lines and a normal introduction do not hide the license", () => {
  const owners = Array.from({ length: 60 }, (_, i) => `Copyright (c) ${1990 + i} Contributor number ${i} and friends`).join("\n");
  assert.equal(detectLicense(`MIT License\n\n${owners}\n\n${MIT}`).spdx, "MIT");
  assert.equal(detectLicense(`All code in this repository is released under the following terms.\n${MIT}`).spdx, "MIT");
  const notice = "Tool\nCopyright (C) 2020 X\nThis program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License";
  assert.equal(detectLicense(notice).spdx, "GPL-3.0");
});

test("the clauses next to the first BSD text decide its variant", () => {
  const two = "Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: 1. keep 2. keep.";
  assert.equal(detectLicense(two).spdx, "BSD-2-Clause");
  assert.equal(detectLicense(`${two} 3. Neither the name of X nor the names of its contributors may be used`).spdx, "BSD-3-Clause");
  assert.equal(detectLicense(`${two}${" x".repeat(1500)} ${two} Neither the name of Y`).spdx, "BSD-2-Clause");
});

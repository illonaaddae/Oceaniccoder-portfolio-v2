/**
 * Every media file the code itself links to (src/, api/, public/ and
 * index.html): bundled defaults, fallbacks and sample data. The Storage tab
 * counts these as in use, so a clean-up never deletes an image the site
 * shows when a row is empty. codeMediaIds.test.ts fails when a file in the
 * repo links to a media id missing here, or when an id here is no longer
 * linked; it prints the list to paste.
 */
export const CODE_MEDIA_IDS: readonly string[] = [
  "69444cdb00195a0cc8ab",
  "69444cdd0020f51410ef",
  "69444cdf000b777ae190",
  "69444ce0003751f98136",
  "69444ce2001c95350c4b",
  "69444ce3002c5e175da5",
  "69444ce4002974596ca8",
  "69444ce60028e9b96e28",
  "69444ce8001e445ec46b",
  "69444ce9003e253e4249",
  "69444ceb001c1eda1331",
  "69444cec0011ec4fc0d8",
  "69444ced001d6821a234",
  "69444cef000da2150f34",
  "69444cf000057a457f95",
  "69444cf00032bc7780ff",
  "69444cf7002630d6e37f",
  "69444cf8000fb4abc729",
  "69444cf9000034490b06",
  "69444cf90028bcba5187",
  "69444cfa002656e07bf5",
  "69444cfb0020fb902f77",
  "69444cfe00302110bb02",
  "6948881100314d1075c6",
  "694a6af5001bdfefaa0e",
  "694ab00d002790ad9ae3",
  "694ba2b9001d13a8d15b",
  "6993067b0035b3c8b08a",
  "69e29c4c0021582ca198",
  "6a08dac800096013ea70",
  "6a8adeba00101ae618de",
];

# Customer directory artwork

These compact PNGs provide display defaults for exact company names in
`lib/customer-directory.ts`. An uploaded customer logo takes precedence.
When an upload is removed or unavailable, the directory shows the matching
default or initials. No files are written to customer records. Reports keep
using the customer's uploaded artwork.

- [Jasper Products](https://www.jasperproducts.com/wp-content/uploads/2020/06/JP-logo-1.jpg)
- [Pepsi](https://commons.wikimedia.org/wiki/File:Pepsi_2023.svg)
- [TAT Technologies](https://tat-technologies.com/wp-content/uploads/2025/02/logo.svg), with dark lettering for the white background
- [Weldco Manufacturing](https://www.weldcomfg.com/), black horizontal wordmark

Preserve the original proportions and use transparent or white backgrounds.
Run `node tests/customer-directory.cjs` when changing name mappings or layout thresholds.

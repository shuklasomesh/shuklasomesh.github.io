---
title: Hindi text turns into question marks in a Java PDF: why, and what works
description: Helvetica has no Devanagari letters, so Hindi disappears from the PDF. How Apache FOP with Noto Sans Devanagari fixes it, and the hidden character that breaks it again.
date: 2026-12-25
series: backend
for: somesh
tags: java, pdf, hindi, devanagari, apache fop
rank: 3
draft: false
---

Hindi becomes question marks or empty space in a PDF when the font has no Devanagari letters or the library cannot shape them. Helvetica, the usual default, has none. What worked for me in Spring Boot is Apache FOP with the font Noto Sans Devanagari built into the file.

I needed it for study notes that a school's parents open on their phones, in Hindi and in English.

## Two things have to be right

**The font must contain the letters.** The built-in PDF fonts cover Latin letters only. Writing Hindi with them gives `?` or nothing, often without an error.

**The letters must be shaped.** In Devanagari, letters change their form and place. In कि, the vowel sign is written before the consonant although it is typed after it. A library that places one letter after the other gives you text that is there, but wrong. Ask somebody who reads Hindi to look at the page. A test that only checks for "no question marks" will pass on a wrong page.

## The setup with Apache FOP

Put the font files into your resources and name them in the FOP configuration:

```xml
<fop version="1.0">
  <renderers>
    <renderer mime="application/pdf">
      <fonts>
        <font kerning="yes" embed-url="fonts/NotoSansDevanagari-Regular.ttf">
          <font-triplet name="NotoDeva" style="normal" weight="normal"/>
        </font>
        <font kerning="yes" embed-url="fonts/NotoSansDevanagari-Bold.ttf">
          <font-triplet name="NotoDeva" style="normal" weight="bold"/>
        </font>
      </fonts>
    </renderer>
  </renderers>
</fop>
```

Then name the family in the page itself:

```xml
<fo:block font-family="NotoDeva" font-size="12pt" language="hi">कक्षा 9 विज्ञान</fo:block>
```

## The hidden character that breaks it again

FOP reads XML, and XML 1.0 does not allow most control characters. Text that comes from an AI model or a copied document sometimes holds one, for example a bell character, which nobody can see. The parser stops, and the PDF fails.

Clean the text before it goes in:

```java
static String cleanForXml(String s) {
  StringBuilder out = new StringBuilder(s.length());
  s.codePoints()
   .filter(c -> c == 0x9 || c == 0xA || c == 0xD
       || (c >= 0x20 && c <= 0xD7FF)
       || (c >= 0xE000 && c <= 0xFFFD)
       || (c >= 0x10000 && c <= 0x10FFFF))
   .forEach(out::appendCodePoint);
  return out.toString();
}
```

## Never fall back in silence

My first version had a second PDF library as a backup. When FOP failed on one hidden character, the backup took over, and it could not write Hindi. Parents received a page full of question marks, and my log said the PDF was made.

Now the rule is simple: if the Hindi page cannot be made properly, no page is sent, and the teacher sees that it failed. A missing page gets fixed the same day. A broken page gets forwarded.

## FAQ

### Can iText write Hindi?

Not with the built-in fonts. It needs a font with Devanagari letters and support for shaping them, which depends on the version and the add-ons you use. Test with a word such as किताब, not only with single letters.

### Why does the text look right when I copy it but wrong on the page?

The letters are stored correctly but were not shaped when they were drawn. That is a matter of the library, not of the text.

### Which font should I use for Hindi and English on one page?

Noto Sans Devanagari for the Hindi parts and any Latin font for the rest, both built into the file so that it looks the same on every phone.

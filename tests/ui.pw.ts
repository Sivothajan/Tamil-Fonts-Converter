import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test(
    'catalog, search, Bamini converter and Thanglish remain usable at ' +
      width +
      'px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(
        page.getByRole('heading', { name: 'Tamil Fonts Converter' })
      ).toBeVisible();
      await page
        .getByRole('link', { name: /Bamini Convert to or from Bamini/ })
        .click();
      await expect(
        page.getByRole('heading', { name: 'Bamini font converters' })
      ).toBeVisible();
      const search = page.getByRole('combobox', {
        name: 'Search encodings and converters',
      });
      await search.fill('Bamini to Unicode');
      await expect(
        page.getByRole('option', { name: /Bamini to Unicode/ }).first()
      ).toBeVisible();
      await search.press('Enter');
      await expect(page).toHaveURL(/\/f\/Bamini\/t\/Unicode/);
      await page
        .getByRole('textbox', { name: 'Text to convert' })
        .fill('fp fh f');
      await page.getByRole('button', { name: 'Convert', exact: true }).click();
      await expect(
        page.getByRole('textbox', { name: 'Converted text' })
      ).toHaveValue('\u0b95\u0bbf \u0b95\u0bbe \u0b95');
      await page.goto('/f/Thanglish/t/Unicode');
      await expect(page.getByText('Model: Lekhani')).toBeVisible();
      await page
        .getByRole('textbox', { name: 'Text to convert' })
        .fill('enna seikiraai');
      const button = page.getByRole('button', { name: 'Convert', exact: true });
      if (await button.isEnabled()) await button.click();
      const output = page.getByRole('region', { name: 'Converted text' });
      await expect(output).toContainText(
        '\u0b8e\u0ba9\u0bcd\u0ba9 \u0b9a\u0bc6\u0baf\u0bcd\u0b95\u0bbf\u0bb1\u0bbe\u0baf\u0bcd'
      );
      await page.getByRole('switch', { name: 'Live typing' }).focus();
      await page.keyboard.press('Space');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width);
    }
  );
}

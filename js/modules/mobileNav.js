/**
 * PriceLister — Mobile Navigation Entry Point
 * Delegates to the dedicated MobileAppShell & Mobile UX Engine architecture
 * inside ./js/mobile/. Preserves the initMobileNav() export for app.html.
 */

import { initMobileAppShell } from '../mobile/mobileAppShell.js';

export function initMobileNav() {
    initMobileAppShell();
}

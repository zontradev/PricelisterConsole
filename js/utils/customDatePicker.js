/**
 * PriceLister Custom Date & Datetime Picker
 * Modern, responsive calendar and time-selection popover that replaces native browser widgets
 * across the entire application with unified, high-polish UI/UX.
 */

let activePickerInstance = null;

export class CustomDatePicker {
    constructor(inputElement, options = {}) {
        this.input = inputElement;
        this.options = {
            mode: options.mode || (inputElement.type === 'datetime-local' ? 'datetime' : 'date'),
            minDate: options.minDate || inputElement.min || null,
            maxDate: options.maxDate || inputElement.max || null,
            onSelect: options.onSelect || null,
            showPresets: options.showPresets !== undefined ? options.showPresets : true,
            zIndex: options.zIndex || 1000002,
            ...options
        };

        this.currentViewDate = new Date();
        this.selectedDate = null;
        this.selectedTime = { hours: 12, minutes: 0, ampm: 'PM' };
        this.popover = null;
        this.isOpen = false;

        this.parseInitialValue();
        this.bindEvents();
    }

    parseInitialValue() {
        const val = this.input.value ? this.input.value.trim() : '';
        if (val) {
            const parsed = new Date(val);
            if (!isNaN(parsed.getTime())) {
                this.selectedDate = new Date(parsed);
                this.currentViewDate = new Date(parsed);
                let h = parsed.getHours();
                const m = parsed.getMinutes();
                const ampm = h >= 12 ? 'PM' : 'AM';
                h = h % 12;
                if (h === 0) h = 12;
                this.selectedTime = { hours: h, minutes: m, ampm };
                return;
            }
        }
        // Default time to current time or noon
        const now = new Date();
        this.currentViewDate = new Date(now);
        let curH = now.getHours();
        const curM = Math.round(now.getMinutes() / 5) * 5 % 60;
        const curAmPm = curH >= 12 ? 'PM' : 'AM';
        curH = curH % 12;
        if (curH === 0) curH = 12;
        this.selectedTime = { hours: curH, minutes: curM, ampm: curAmPm };
    }

    bindEvents() {
        // Prevent default native browser picker
        const openHandler = (e) => {
            if (this.input.disabled || this.input.readOnly) return;
            e.preventDefault();
            e.stopPropagation();
            this.open();
        };

        this.input.addEventListener('click', openHandler);
        this.input.addEventListener('focus', openHandler);
        this.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                e.preventDefault();
                this.open();
            } else if (e.key === 'Escape' && this.isOpen) {
                e.preventDefault();
                this.close();
            }
        });

        // Also check if there's a sibling calendar icon/button
        const parent = this.input.parentElement;
        if (parent) {
            const iconTriggers = parent.querySelectorAll('.calendar-trigger, .picker-trigger, svg');
            iconTriggers.forEach(btn => {
                btn.style.cursor = 'pointer';
                btn.addEventListener('click', openHandler);
            });
        }
    }

    open() {
        if (activePickerInstance && activePickerInstance !== this) {
            activePickerInstance.close();
        }

        this.parseInitialValue();
        this.createPopover();
        this.positionPopover();
        this.isOpen = true;
        activePickerInstance = this;

        // Outside click and window resize listeners
        setTimeout(() => {
            document.addEventListener('click', this.handleOutsideClick);
            document.addEventListener('keydown', this.handleKeydown);
            window.addEventListener('resize', this.handleWindowResize);
            window.addEventListener('scroll', this.handleWindowScroll, true);
        }, 10);
    }

    close() {
        if (!this.isOpen) return;
        if (this.popover && this.popover.parentNode) {
            this.popover.parentNode.removeChild(this.popover);
        }
        this.popover = null;
        this.isOpen = false;
        if (activePickerInstance === this) {
            activePickerInstance = null;
        }

        document.removeEventListener('click', this.handleOutsideClick);
        document.removeEventListener('keydown', this.handleKeydown);
        window.removeEventListener('resize', this.handleWindowResize);
        window.removeEventListener('scroll', this.handleWindowScroll, true);
    }

    handleOutsideClick = (e) => {
        if (!this.isOpen || !this.popover) return;
        if (this.popover.contains(e.target) || this.input === e.target || (this.input.parentElement && this.input.parentElement.contains(e.target))) {
            return;
        }
        this.close();
    };

    handleKeydown = (e) => {
        if (!this.isOpen) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            this.close();
        }
    };

    handleWindowResize = () => {
        if (this.isOpen) this.positionPopover();
    };

    handleWindowScroll = (e) => {
        if (!this.isOpen || !this.popover) return;
        if (this.popover.contains(e.target)) return;
        this.positionPopover();
    };

    positionPopover() {
        if (!this.popover || !this.input) return;
        const rect = this.input.getBoundingClientRect();
        const popoverWidth = 320;
        const popoverHeight = this.options.mode === 'datetime' ? 420 : 360;

        let top = rect.bottom + 6;
        let left = rect.left;

        // Viewport overflow bounds check
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        // If overflowing bottom, flip upwards
        if (top + popoverHeight > viewportHeight && rect.top - popoverHeight > 10) {
            top = rect.top - popoverHeight - 6;
        }

        // If overflowing right, shift left
        if (left + popoverWidth > viewportWidth - 10) {
            left = viewportWidth - popoverWidth - 12;
        }
        if (left < 10) left = 10;

        this.popover.style.top = `${Math.round(top)}px`;
        this.popover.style.left = `${Math.round(left)}px`;
    }

    createPopover() {
        const existing = document.querySelector('.pl-datepicker-popover');
        if (existing) existing.remove();

        const pop = document.createElement('div');
        pop.className = 'pl-datepicker-popover';
        pop.style.zIndex = String(this.options.zIndex);
        this.popover = pop;

        this.render();
        document.body.appendChild(pop);
    }

    render() {
        if (!this.popover) return;

        const year = this.currentViewDate.getFullYear();
        const month = this.currentViewDate.getMonth();
        const monthNames = [
            'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
        ];

        const isDateTime = this.options.mode === 'datetime';

        this.popover.innerHTML = `
            <div class="pl-dp-card">
                <!-- HEADER NAVIGATION -->
                <div class="pl-dp-header">
                    <button type="button" class="pl-dp-nav-btn pl-dp-prev-month" title="Previous Month" aria-label="Previous Month">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <div class="pl-dp-title">
                        <span class="pl-dp-month-label">${monthNames[month]}</span>
                        <span class="pl-dp-year-label">${year}</span>
                    </div>
                    <button type="button" class="pl-dp-nav-btn pl-dp-next-month" title="Next Month" aria-label="Next Month">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                </div>

                <!-- PRESETS (OPTIONAL SHORTCUTS) -->
                ${this.options.showPresets ? `
                    <div class="pl-dp-presets">
                        <button type="button" class="pl-dp-preset-btn" data-preset="today">Today</button>
                        <button type="button" class="pl-dp-preset-btn" data-preset="tomorrow">Tomorrow</button>
                        <button type="button" class="pl-dp-preset-btn" data-preset="week">+7 Days</button>
                        <button type="button" class="pl-dp-preset-btn" data-preset="month">+30 Days</button>
                    </div>
                ` : ''}

                <!-- WEEKDAY NAMES -->
                <div class="pl-dp-weekdays">
                    <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
                </div>

                <!-- DAYS GRID -->
                <div class="pl-dp-days">
                    ${this.renderDaysGrid(year, month)}
                </div>

                <!-- TIME CONTROLS (DATETIME MODE ONLY) -->
                ${isDateTime ? `
                    <div class="pl-dp-time-section">
                        <div class="pl-dp-time-label">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                            <span>Time:</span>
                        </div>
                        <div class="pl-dp-time-controls">
                            <select class="pl-dp-time-select pl-dp-hour-select" aria-label="Hour">
                                ${Array.from({ length: 12 }, (_, i) => i + 1).map(h => {
                                    const val = h;
                                    const sel = this.selectedTime.hours === val ? 'selected' : '';
                                    return `<option value="${val}" ${sel}>${String(val).padStart(2, '0')}</option>`;
                                }).join('')}
                            </select>
                            <span class="pl-dp-time-sep">:</span>
                            <select class="pl-dp-time-select pl-dp-min-select" aria-label="Minute">
                                ${Array.from({ length: 12 }, (_, i) => i * 5).map(m => {
                                    const val = m;
                                    const sel = this.selectedTime.minutes === val ? 'selected' : '';
                                    return `<option value="${val}" ${sel}>${String(val).padStart(2, '0')}</option>`;
                                }).join('')}
                            </select>
                            <div class="pl-dp-ampm-group">
                                <button type="button" class="pl-dp-ampm-btn ${this.selectedTime.ampm === 'AM' ? 'active' : ''}" data-ampm="AM">AM</button>
                                <button type="button" class="pl-dp-ampm-btn ${this.selectedTime.ampm === 'PM' ? 'active' : ''}" data-ampm="PM">PM</button>
                            </div>
                        </div>
                    </div>
                ` : ''}

                <!-- ACTIONS FOOTER -->
                <div class="pl-dp-footer">
                    <button type="button" class="pl-dp-action-btn pl-dp-btn-clear">Clear</button>
                    <div style="display:flex; gap:0.4rem; align-items:center;">
                        <button type="button" class="pl-dp-action-btn pl-dp-btn-today">Today</button>
                        <button type="button" class="pl-dp-action-btn pl-dp-btn-done">Done</button>
                    </div>
                </div>
            </div>
        `;

        this.bindPopoverEvents();
    }

    renderDaysGrid(year, month) {
        const firstDayOfMonth = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const daysInPrevMonth = new Date(year, month, 0).getDate();

        const today = new Date();
        const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
        const todayDateNum = today.getDate();

        let selYear = null, selMonth = null, selDate = null;
        if (this.selectedDate) {
            selYear = this.selectedDate.getFullYear();
            selMonth = this.selectedDate.getMonth();
            selDate = this.selectedDate.getDate();
        }

        let cells = [];

        // Previous month trailing days
        for (let i = firstDayOfMonth - 1; i >= 0; i--) {
            const dayNum = daysInPrevMonth - i;
            cells.push(`
                <button type="button" class="pl-dp-day pl-dp-day-muted" data-prev-day="${dayNum}">
                    ${dayNum}
                </button>
            `);
        }

        // Current month days
        for (let d = 1; d <= daysInMonth; d++) {
            const isToday = isCurrentMonth && d === todayDateNum;
            const isSelected = selYear === year && selMonth === month && selDate === d;
            const cls = [
                'pl-dp-day',
                isToday ? 'is-today' : '',
                isSelected ? 'is-selected' : ''
            ].filter(Boolean).join(' ');

            cells.push(`
                <button type="button" class="${cls}" data-day="${d}">
                    ${d}
                </button>
            `);
        }

        // Next month leading days to complete standard 35 or 42 grid
        const totalSoFar = cells.length;
        const totalSlots = totalSoFar <= 35 ? 35 : 42;
        const remaining = totalSlots - totalSoFar;
        for (let nextD = 1; nextD <= remaining; nextD++) {
            cells.push(`
                <button type="button" class="pl-dp-day pl-dp-day-muted" data-next-day="${nextD}">
                    ${nextD}
                </button>
            `);
        }

        return cells.join('');
    }

    bindPopoverEvents() {
        if (!this.popover) return;

        // Month Navigation
        const prevBtn = this.popover.querySelector('.pl-dp-prev-month');
        const nextBtn = this.popover.querySelector('.pl-dp-next-month');

        if (prevBtn) {
            prevBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.currentViewDate.setMonth(this.currentViewDate.getMonth() - 1);
                this.render();
                this.positionPopover();
            };
        }

        if (nextBtn) {
            nextBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.currentViewDate.setMonth(this.currentViewDate.getMonth() + 1);
                this.render();
                this.positionPopover();
            };
        }

        // Day Selection
        this.popover.querySelectorAll('.pl-dp-day').forEach(btn => {
            btn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const d = btn.getAttribute('data-day');
                const prevD = btn.getAttribute('data-prev-day');
                const nextD = btn.getAttribute('data-next-day');

                let targetYear = this.currentViewDate.getFullYear();
                let targetMonth = this.currentViewDate.getMonth();
                let targetDay = 1;

                if (d) {
                    targetDay = parseInt(d, 10);
                } else if (prevD) {
                    targetMonth -= 1;
                    targetDay = parseInt(prevD, 10);
                } else if (nextD) {
                    targetMonth += 1;
                    targetDay = parseInt(nextD, 10);
                }

                this.selectedDate = new Date(targetYear, targetMonth, targetDay);
                this.currentViewDate = new Date(targetYear, targetMonth, 1);

                if (this.options.mode === 'date') {
                    this.applyValue();
                    this.close();
                } else {
                    this.applyValue(false); // Update input preview without closing
                    this.render();
                    this.positionPopover();
                }
            };
        });

        // Time Selectors (Datetime Mode)
        const hourSel = this.popover.querySelector('.pl-dp-hour-select');
        const minSel = this.popover.querySelector('.pl-dp-min-select');

        if (hourSel) {
            hourSel.onchange = () => {
                this.selectedTime.hours = parseInt(hourSel.value, 10);
                this.applyValue(false);
            };
        }

        if (minSel) {
            minSel.onchange = () => {
                this.selectedTime.minutes = parseInt(minSel.value, 10);
                this.applyValue(false);
            };
        }

        this.popover.querySelectorAll('.pl-dp-ampm-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const ampm = btn.getAttribute('data-ampm');
                this.selectedTime.ampm = ampm;
                this.popover.querySelectorAll('.pl-dp-ampm-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.applyValue(false);
            };
        });

        // Presets
        this.popover.querySelectorAll('.pl-dp-preset-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const p = btn.getAttribute('data-preset');
                const target = new Date();
                if (p === 'today') {
                    // today
                } else if (p === 'tomorrow') {
                    target.setDate(target.getDate() + 1);
                } else if (p === 'week') {
                    target.setDate(target.getDate() + 7);
                } else if (p === 'month') {
                    target.setDate(target.getDate() + 30);
                }

                this.selectedDate = new Date(target);
                this.currentViewDate = new Date(target);
                this.applyValue(this.options.mode === 'date');
                if (this.options.mode === 'date') {
                    this.close();
                } else {
                    this.render();
                    this.positionPopover();
                }
            };
        });

        // Footer Actions
        const clearBtn = this.popover.querySelector('.pl-dp-btn-clear');
        const todayBtn = this.popover.querySelector('.pl-dp-btn-today');
        const doneBtn = this.popover.querySelector('.pl-dp-btn-done');

        if (clearBtn) {
            clearBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.selectedDate = null;
                this.input.value = '';
                this.dispatchInputEvents();
                this.close();
            };
        }

        if (todayBtn) {
            todayBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                const now = new Date();
                this.selectedDate = new Date(now);
                this.currentViewDate = new Date(now);
                let curH = now.getHours();
                const curM = Math.round(now.getMinutes() / 5) * 5 % 60;
                const curAmPm = curH >= 12 ? 'PM' : 'AM';
                curH = curH % 12;
                if (curH === 0) curH = 12;
                this.selectedTime = { hours: curH, minutes: curM, ampm: curAmPm };

                this.applyValue(this.options.mode === 'date');
                if (this.options.mode === 'date') {
                    this.close();
                } else {
                    this.render();
                    this.positionPopover();
                }
            };
        }

        if (doneBtn) {
            doneBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!this.selectedDate) {
                    this.selectedDate = new Date();
                }
                this.applyValue(true);
                this.close();
            };
        }
    }

    applyValue(dispatchEvents = true) {
        if (!this.selectedDate) return;

        const y = this.selectedDate.getFullYear();
        const m = String(this.selectedDate.getMonth() + 1).padStart(2, '0');
        const d = String(this.selectedDate.getDate()).padStart(2, '0');

        let formatted = `${y}-${m}-${d}`;

        if (this.options.mode === 'datetime') {
            let h = this.selectedTime.hours % 12;
            if (this.selectedTime.ampm === 'PM') h += 12;
            const hourStr = String(h).padStart(2, '0');
            const minStr = String(this.selectedTime.minutes).padStart(2, '0');
            formatted = `${y}-${m}-${d}T${hourStr}:${minStr}`;
        }

        this.input.value = formatted;

        if (dispatchEvents) {
            this.dispatchInputEvents();
        }

        if (typeof this.options.onSelect === 'function') {
            this.options.onSelect(formatted, this.selectedDate);
        }
    }

    dispatchInputEvents() {
        this.input.dispatchEvent(new Event('input', { bubbles: true }));
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
    }
}

/**
 * Attaches the custom date picker to a specific input element
 */
export const attachCustomDatePicker = (inputElement, options = {}) => {
    if (!inputElement) return null;
    if (inputElement._customDatePicker) {
        return inputElement._customDatePicker;
    }
    const picker = new CustomDatePicker(inputElement, options);
    inputElement._customDatePicker = picker;
    return picker;
};

/**
 * Scans a root container (or the document) and hooks all date / datetime inputs
 */
export const initGlobalCustomDatePickers = (root = document) => {
    if (!root) return;
    const inputs = root.querySelectorAll('input[type="date"], input[type="datetime-local"], input.custom-datepicker');
    inputs.forEach(input => {
        if (!input._customDatePicker) {
            // Apply custom styling class
            input.classList.add('custom-dp-input');
            attachCustomDatePicker(input);
        }
    });
};

// Auto-initialize when window loads or DOM is ready
if (typeof window !== 'undefined') {
    window.attachCustomDatePicker = attachCustomDatePicker;
    window.initGlobalCustomDatePickers = initGlobalCustomDatePickers;

    // Capture click on any date or datetime-local inputs to suppress native browser widgets and open custom picker
    document.addEventListener('click', (e) => {
        const target = e.target;
        if (target && target.tagName === 'INPUT' && (target.type === 'date' || target.type === 'datetime-local')) {
            if (target.disabled || target.readOnly) return;
            e.preventDefault();
            e.stopPropagation();
            if (!target._customDatePicker) {
                target.classList.add('custom-dp-input');
                attachCustomDatePicker(target);
            }
            if (target._customDatePicker) {
                target._customDatePicker.open();
            }
        }
    }, true);

    document.addEventListener('DOMContentLoaded', () => {
        initGlobalCustomDatePickers(document);
    });
}

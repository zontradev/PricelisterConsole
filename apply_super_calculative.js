const fs = require('fs');

let code = fs.readFileSync('js/modules/analyticsHub.js', 'utf8');

// 1. Add hierarchy dialog state variables
const stateTarget = `        // Daily Report (4 Tree Grid: Year | Month | Week | Day)
        let dailySelectedWeek = 'ALL';
        let dailySelectedDay = 'ALL';`;

const stateReplacement = `        // Hierarchy Dialog Open States (1 Dialog Option Popover)
        let isDailyHierarchyOpen = false;
        let isWeeklyHierarchyOpen = false;
        let isMonthlyHierarchyOpen = false;
        let isYearlyHierarchyOpen = false;

        // Daily Report (4 Tree Grid: Year | Month | Week | Day)
        let dailySelectedWeek = 'ALL';
        let dailySelectedDay = 'ALL';`;

if (code.includes(stateTarget)) {
    code = code.replace(stateTarget, stateReplacement);
    console.log('Added hierarchy dialog open states.');
}

// 2. Add renderHierarchyDialogHtml and update renderQueryPanelHtml
const queryPanelTargetStart = "        // Parametric Query Filter States (Invoice, Item, Profit, Revenue, Date Range)";
const queryPanelTargetEnd = "        let weeklyDurationRange = '8W'; // '4W', '8W', '12W', 'ALL'";

const newHelpers = `        // Parametric Query Filter States (Invoice, Item, Profit, Revenue, Date Range)
        const createQueryFilterState = () => ({
            isOpen: false,
            minInvoices: '',
            maxInvoices: '',
            minItems: '',
            maxItems: '',
            minRev: '',
            maxRev: '',
            minProfit: '',
            maxProfit: '',
            startDate: '',
            endDate: ''
        });

        const dailyQuery = createQueryFilterState();
        const weeklyQuery = createQueryFilterState();
        const monthlyQuery = createQueryFilterState();
        const yearlyQuery = createQueryFilterState();

        // Unified Invoice Time Hierarchy Helper (Year, Month, Week, Day)
        const getInvoiceHierarchy = (inv) => {
            const t = getInvoiceTime(inv);
            if (!t) return null;
            const d = new Date(t);
            const year = d.getFullYear();
            const month = d.getMonth();
            const monthKey = \`\${year}-\${String(month + 1).padStart(2, '0')}\`;
            const monthName = d.toLocaleDateString(undefined, { month: 'short' });
            const fullMonthName = d.toLocaleDateString(undefined, { month: 'long' });
            const dayOfMonth = d.getDate();
            const dayKey = \`\${year}-\${String(month + 1).padStart(2, '0')}-\${String(dayOfMonth).padStart(2, '0')}\`;
            const dayLabel = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

            const dayOfWeek = d.getDay();
            const diff = d.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
            const startOfWeek = new Date(d.getFullYear(), d.getMonth(), diff);
            startOfWeek.setHours(0, 0, 0, 0);
            const endOfWeek = new Date(startOfWeek.getTime() + 6 * 24 * 60 * 60 * 1000);
            const weekNum = Math.ceil((startOfWeek.getTime() - new Date(startOfWeek.getFullYear(), 0, 1).getTime()) / (7 * 24 * 60 * 60 * 1000));
            const weekKey = \`\${startOfWeek.getFullYear()}-W\${String(weekNum).padStart(2, '0')}\`;
            const weekLabel = \`W\${weekNum} (\${startOfWeek.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – \${endOfWeek.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})\`;

            return {
                timestamp: t,
                year,
                month,
                monthKey,
                monthName,
                fullMonthName,
                dayKey,
                dayLabel,
                weekKey,
                weekLabel
            };
        };

        // ---------------------------------------------------------------------
        // 1 DIALOG OPTION: Horizontal Grid Popover (Year | Month | Week | Day)
        // With vertical scroll on demand for each list column
        // ---------------------------------------------------------------------
        const renderHierarchyDialogHtml = (config) => {
            const { type, selectedYear, selectedMonth, selectedWeek, selectedDay, availableYears, availableMonths, availableWeeks, availableDays, isOpen } = config;
            
            let summaryParts = [];
            if (selectedYear !== 'ALL') summaryParts.push(String(selectedYear));
            else summaryParts.push('All Years');

            if (type !== 'YEARLY') {
                if (selectedMonth !== 'ALL') {
                    const mObj = availableMonths.find(m => m.key === selectedMonth);
                    summaryParts.push(mObj ? mObj.monthName : selectedMonth);
                } else {
                    summaryParts.push('All Months');
                }
            }

            if (type === 'DAILY' || type === 'WEEKLY') {
                if (selectedWeek !== 'ALL') {
                    const wObj = availableWeeks.find(w => w.key === selectedWeek);
                    summaryParts.push(wObj ? wObj.label.split(' ')[0] : 'Week');
                } else {
                    summaryParts.push('All Weeks');
                }
            }

            if (type === 'DAILY') {
                if (selectedDay !== 'ALL') {
                    const dObj = availableDays.find(d => d.key === selectedDay);
                    summaryParts.push(dObj ? dObj.label : 'Day');
                } else {
                    summaryParts.push('All Days');
                }
            }

            const summaryText = summaryParts.join(' • ');
            const prefix = type.toLowerCase();
            const gridClass = type === 'DAILY' ? 'hierarchy-grid-4' : (type === 'WEEKLY' ? 'hierarchy-grid-3' : (type === 'MONTHLY' ? 'hierarchy-grid-2' : 'hierarchy-grid-1'));

            return \`
                <div class="hierarchy-dialog-wrapper" id="\${prefix}-hierarchy-wrapper">
                    <button type="button" class="hierarchy-trigger-btn \${isOpen ? 'active' : ''}" id="btn-toggle-\${prefix}-hierarchy" title="Select Date Scope">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                        <span id="\${prefix}-hierarchy-summary" style="max-width:250px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">\${summaryText}</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                    </button>

                    <div class="hierarchy-dialog-popover" id="\${prefix}-hierarchy-popover" style="display: \${isOpen ? 'block' : 'none'};">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.85rem; padding-bottom:0.6rem; border-bottom:1px solid rgba(226,232,240,0.9);">
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span style="font-weight:800; font-size:0.84rem; color:var(--text-primary);">Date Scope Selector</span>
                                <span style="font-size:0.72rem; color:var(--text-muted); font-weight:600;">Horizontal Grid • Vertical Scroll</span>
                            </div>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <button type="button" class="btn btn-sm btn-secondary hierarchy-reset-all-btn" data-type="\${type}" style="font-size:0.72rem; padding:3px 9px; font-weight:700;">
                                    Reset to All
                                </button>
                                <button type="button" class="btn btn-sm btn-secondary hierarchy-close-btn" data-type="\${type}" style="padding:2px 7px; font-size:0.8rem; font-weight:800; line-height:1;">
                                    ✕
                                </button>
                            </div>
                        </div>

                        <div class="hierarchy-grid \${gridClass}">
                            <!-- Col 1: Year -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Year</span>
                                    <span style="font-size:0.65rem; color:var(--text-muted);">\${availableYears.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn \${selectedYear === 'ALL' ? 'active' : ''}" data-type="\${type}" data-tier="year" data-val="ALL">All Years</button>
                                    \${availableYears.map(yr => \`
                                        <button type="button" class="hierarchy-item-btn \${String(yr) === String(selectedYear) ? 'active' : ''}" data-type="\${type}" data-tier="year" data-val="\${yr}">\${yr}</button>
                                    \`).join('')}
                                </div>
                            </div>

                            \${type !== 'YEARLY' ? \`
                            <!-- Col 2: Month -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Month</span>
                                    <span style="font-size:0.65rem; color:var(--text-muted);">\${availableMonths.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn \${selectedMonth === 'ALL' ? 'active' : ''}" data-type="\${type}" data-tier="month" data-val="ALL">All Months</button>
                                    \${availableMonths.map(m => \`
                                        <button type="button" class="hierarchy-item-btn \${m.key === selectedMonth ? 'active' : ''}" data-type="\${type}" data-tier="month" data-val="\${m.key}">
                                            \${m.monthName}\${selectedYear === 'ALL' ? ' ' + m.year : ''}
                                        </button>
                                    \`).join('')}
                                </div>
                            </div>
                            \` : ''}

                            \${type === 'DAILY' || type === 'WEEKLY' ? \`
                            <!-- Col 3: Week -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Week</span>
                                    <span style="font-size:0.65rem; color:var(--text-muted);">\${availableWeeks.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn \${selectedWeek === 'ALL' ? 'active' : ''}" data-type="\${type}" data-tier="week" data-val="ALL">All Weeks</button>
                                    \${availableWeeks.map(w => \`
                                        <button type="button" class="hierarchy-item-btn \${w.key === selectedWeek ? 'active' : ''}" data-type="\${type}" data-tier="week" data-val="\${w.key}" title="\${w.label}">
                                            \${w.label}
                                        </button>
                                    \`).join('')}
                                </div>
                            </div>
                            \` : ''}

                            \${type === 'DAILY' ? \`
                            <!-- Col 4: Day -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Day</span>
                                    <span style="font-size:0.65rem; color:var(--text-muted);">\${availableDays.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn \${selectedDay === 'ALL' ? 'active' : ''}" data-type="\${type}" data-tier="day" data-val="ALL">All Days</button>
                                    \${availableDays.map(d => \`
                                        <button type="button" class="hierarchy-item-btn \${d.key === selectedDay ? 'active' : ''}" data-type="\${type}" data-tier="day" data-val="\${d.key}" title="\${d.label}">
                                            \${d.label}
                                        </button>
                                    \`).join('')}
                                </div>
                            </div>
                            \` : ''}
                        </div>
                    </div>
                </div>
            \`;
        };

        // ---------------------------------------------------------------------
        // CALCULATIVE QUERY PANEL (In-Place Search - Zero UI Refresh - No Overview Analytics Disruption)
        // ---------------------------------------------------------------------
        const renderQueryPanelHtml = (prefix, q, matchingCount, totalCount) => {
            return \`
                <div id="\${prefix}-query-panel" class="query-options-panel" style="display: \${q.isOpen ? 'block' : 'none'}; margin-bottom:1.5rem; padding:1.25rem 1.4rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; border-bottom:1px solid var(--border-color); padding-bottom:0.65rem;">
                        <div style="display:flex; align-items:center; gap:0.6rem;">
                            <div style="width:28px; height:28px; border-radius:8px; background:rgba(37,99,235,0.1); color:var(--primary); display:flex; align-items:center; justify-content:center;">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                            </div>
                            <div>
                                <h4 style="margin:0; font-size:0.95rem; font-weight:800; color:var(--text-primary);">Calculative Query Options</h4>
                                <span style="font-size:0.75rem; color:var(--text-muted);">Parametric ranges: Invoices, Items, Profit, Revenue &amp; Date Range</span>
                            </div>
                        </div>
                        <button id="btn-close-\${prefix}-query" class="btn btn-sm btn-secondary" style="border-radius:9999px; padding:3px 10px; font-size:0.75rem; font-weight:700; cursor:pointer;">&times; Close</button>
                    </div>

                    <!-- 5 Parametric Ranges -->
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap:1rem; margin-bottom:1.15rem;">
                        
                        <!-- 1. Invoice Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Invoice Range
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="\${prefix}-q-min-inv" placeholder="Min" value="\${q.minInvoices}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="\${prefix}-q-max-inv" placeholder="Max" value="\${q.maxInvoices}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 2. Item Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Item Range
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="\${prefix}-q-min-items" placeholder="Min" value="\${q.minItems}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="\${prefix}-q-max-items" placeholder="Max" value="\${q.maxItems}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 3. Revenue Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Revenue Range ($)
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="\${prefix}-q-min-rev" placeholder="Min $" value="\${q.minRev}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="\${prefix}-q-max-rev" placeholder="Max $" value="\${q.maxRev}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 4. Profit Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Profit Range ($)
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="\${prefix}-q-min-profit" placeholder="Min $" value="\${q.minProfit}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="\${prefix}-q-max-profit" placeholder="Max $" value="\${q.maxProfit}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 5. Date Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Date Range
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="date" id="\${prefix}-q-start-date" value="\${q.startDate}" class="form-control" style="font-size:0.76rem; padding:4px 6px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="date" id="\${prefix}-q-end-date" value="\${q.endDate}" class="form-control" style="font-size:0.76rem; padding:4px 6px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                    </div>

                    <!-- Query Action Bar -->
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; padding-top:0.75rem; border-top:1px dashed var(--border-color);">
                        <div style="display:flex; align-items:center; gap:0.6rem; font-size:0.82rem; color:var(--text-secondary);">
                            <span>Matching: <strong id="\${prefix}-q-matching-count" style="color:var(--primary); font-size:0.92rem;">\${matchingCount}</strong> of \${totalCount} records</span>
                            <span id="\${prefix}-q-active-badge" class="badge" style="background:rgba(16,185,129,0.12); color:#059669; font-weight:800; font-size:0.75rem; display:none;">Active Query Filter</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.5rem;">
                            <button id="btn-reset-\${prefix}-query" class="btn btn-sm btn-secondary" style="font-weight:700; font-size:0.78rem; padding:5px 14px; border-radius:8px; cursor:pointer;">Reset Filters</button>
                            <button id="btn-apply-\${prefix}-query" class="btn btn-sm btn-primary" style="font-weight:700; font-size:0.78rem; padding:5px 18px; border-radius:8px; cursor:pointer;">Apply Query</button>
                        </div>
                    </div>
                </div>
            \`;
        };
`;

const helpersStartIdx = code.indexOf(queryPanelTargetStart);
const helpersEndIdx = code.indexOf(queryPanelTargetEnd);

if (helpersStartIdx !== -1 && helpersEndIdx !== -1) {
    code = code.substring(0, helpersStartIdx) + newHelpers + "\n        " + code.substring(helpersEndIdx);
    console.log('Successfully updated helpers and renderQueryPanelHtml.');
} else {
    console.error('Could not find boundaries for helpers', { helpersStartIdx, helpersEndIdx });
}

fs.writeFileSync('js/modules/analyticsHub.js', code, 'utf8');
console.log('Step 1 applied successfully.');


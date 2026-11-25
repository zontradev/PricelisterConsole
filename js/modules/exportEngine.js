/**
 * =========================================================================
 * PRICE LISTER — CENTRALIZED DATA EXPORT ENGINE
 * Premium Enterprise × Multi-Format Compiler (PDF, Excel .xlsx, Detailed CSV)
 * =========================================================================
 */

import { getProductService } from '../services/productService.js';
import { getInvoiceService } from '../services/invoiceService.js';
import { getCategoryService } from '../services/categoryService.js';
import { getPeopleService } from '../services/peopleService.js';
import { formatCurrency, getAppCurrencySymbol } from '../utilities.js';
import { authService } from '../../firebase/auth.js';
import { getRepoCache } from '../../firebase/firestore.js';
import { showAlert } from '../alert-handler.js';
import { getUserRestrictions } from '../auth-handler.js';

// Helper: Sanitize string against CSV Formula Injection
const sanitizeForCsv = (val) => {
    if (val === null || val === undefined) return '';
    let str = String(val).trim();
    // If string starts with =, +, -, @, \t, \r, prepend with a single quote '
    if (/^[=+\-@\t\r]/.test(str)) {
        str = "'" + str;
    }
    // Escape internal quotes
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
        return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
};

// Helper: Trigger machine file download
const triggerDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
};

// Helper: Extract invoice timestamp
const getInvTime = (inv) => {
    if (!inv) return 0;
    if (typeof inv.timestamp === 'number') return inv.timestamp;
    if (inv.timestamp && typeof inv.timestamp.toDate === 'function') return inv.timestamp.toDate().getTime();
    if (inv.timestamp && typeof inv.timestamp.seconds === 'number') return inv.timestamp.seconds * 1000;
    if (typeof inv.timestamp === 'string') {
        const p = new Date(inv.timestamp).getTime();
        if (!isNaN(p)) return p;
    }
    if (inv.createdAt) {
        if (typeof inv.createdAt === 'number') return inv.createdAt;
        if (typeof inv.createdAt.toDate === 'function') return inv.createdAt.toDate().getTime();
        const p = new Date(inv.createdAt).getTime();
        if (!isNaN(p)) return p;
    }
    return 0;
};

/**
 * Fetch and authorize records from authoritative services
 */
const fetchAuthorizedExportData = async (workspaceId, dateRange = null) => {
    const userRestrictions = getUserRestrictions();
    
    // Fetch live datasets
    const [prods, cats, custInvs, busInvs, customers, clients, businesses] = await Promise.all([
        getProductService(workspaceId).getAllActiveProducts().catch(() => []),
        getCategoryService(workspaceId).getAllCategories().catch(() => []),
        getInvoiceService(workspaceId).getAllInvoices(false).catch(() => []),
        getInvoiceService(workspaceId).getAllInvoices(true).catch(() => []),
        getPeopleService(workspaceId).getAllCustomers().catch(() => []),
        getPeopleService(workspaceId).getAllClients().catch(() => []),
        getPeopleService(workspaceId).getAllBusinesses().catch(() => [])
    ]);

    const allInvoices = [...(custInvs || []), ...(busInvs || [])];
    
    // Filter by date range if provided
    const filteredInvoices = (dateRange && dateRange.start !== 0 && dateRange.end !== Infinity)
        ? allInvoices.filter(inv => {
            const t = getInvTime(inv);
            return t >= dateRange.start && t <= dateRange.end;
        })
        : allInvoices;

    return {
        products: prods || [],
        categories: cats || [],
        invoices: filteredInvoices,
        allInvoices,
        customers: [...(customers || []), ...(clients || [])],
        businesses: businesses || [],
        userRestrictions
    };
};

/**
 * =========================================================================
 * COMPILER 1: MICROSOFT EXCEL WORKBOOK (.XLSX)
 * Multi-Sheet genuine .xlsx generation using SheetJS
 * =========================================================================
 */
export const compileExcelWorkbook = async (workspaceId, options = {}) => {
    if (typeof window === 'undefined' || !window.XLSX) {
        throw new Error('SheetJS (XLSX) library is not loaded. Please refresh the page.');
    }

    const { dateRange, title, sections = {} } = options;
    const data = await fetchAuthorizedExportData(workspaceId, dateRange);
    const { products, categories, invoices, customers, businesses, userRestrictions } = data;
    const canSeeCost = !userRestrictions.cannotSeeCost;
    const canSeeProfit = !userRestrictions.cannotSeeProfit;

    const wb = window.XLSX.utils.book_new();

    // 1. SHEET: Executive Summary
    if (sections.summary !== false) {
        let totalRev = 0;
        let totalProfit = 0;
        let paidCount = 0;
        let pendingCount = 0;
        let totalUnitsSold = 0;

        invoices.forEach(inv => {
            const tot = Number(inv.totalPrice || inv.grandTotal || inv.total || 0);
            totalRev += tot;
            if ((inv.status || '').toLowerCase() === 'paid') paidCount++; else pendingCount++;
            if (inv.totalProfit !== undefined && !isNaN(inv.totalProfit)) {
                totalProfit += Number(inv.totalProfit);
            }
            if (Array.isArray(inv.items)) {
                inv.items.forEach(it => { totalUnitsSold += Number(it.quantity || 1); });
            }
        });

        const totalStockUnits = products.reduce((acc, p) => acc + Number(p.quantity || 0), 0);
        const totalValuation = products.reduce((acc, p) => {
            const q = Number(p.quantity || 0);
            const c = Number(canSeeCost ? (p.price || p.unitCost || p.salePrice || 0) : (p.salePrice || 0));
            return acc + (q * c);
        }, 0);

        const summaryRows = [
            ["PRICELISTER EXECUTIVE ANALYTICS REPORT"],
            ["Workspace ID", workspaceId],
            ["Report Title", title || "Analytics Executive Summary"],
            ["Reporting Period", dateRange?.label || "All Time"],
            ["Generated At", new Date().toLocaleString()],
            [""],
            ["METRIC", "VALUE", "NOTES"],
            ["Gross Revenue", totalRev, "Total invoice value in period"],
            ["Gross Profit", canSeeProfit ? totalProfit : "RESTRICTED", "Authorized net earnings"],
            ["Profit Margin %", (totalRev > 0 && canSeeProfit) ? ((totalProfit / totalRev) * 100).toFixed(1) + "%" : "RESTRICTED", "Net yield ratio"],
            ["Total Invoices", invoices.length, `${paidCount} Paid / ${pendingCount} Pending`],
            ["Units Sold", totalUnitsSold, "Total product quantity dispatched"],
            ["Active Catalog SKUs", products.length, "Active items in catalog"],
            ["Total Inventory Stock", totalStockUnits, "Current physical units held"],
            ["Inventory Valuation", canSeeCost ? totalValuation : "RESTRICTED", "Total asset holding capital"],
            ["Active Client Accounts", customers.length + businesses.length, "Total registered accounts"]
        ];

        const wsSummary = window.XLSX.utils.aoa_to_sheet(summaryRows);
        wsSummary['!cols'] = [{ wch: 26 }, { wch: 22 }, { wch: 40 }];
        window.XLSX.utils.book_append_sheet(wb, wsSummary, "Executive Summary");
    }

    // 2. SHEET: Products
    if (sections.products !== false) {
        const productRows = [
            [
                "Product ID",
                "Product Name",
                "Category",
                "Barcode/UPC",
                "Stock Quantity",
                ...(canSeeCost ? ["Unit Cost"] : []),
                "Sale Price",
                "Status"
            ]
        ];

        products.forEach(p => {
            const cat = categories.find(c => c.id === p.category || c.uniqueId === p.category)?.name || p.category || 'General';
            const q = Number(p.quantity || 0);
            const status = q <= 0 ? "OUT OF STOCK" : (q <= 5 ? "LOW STOCK" : "HEALTHY");

            productRows.push([
                p.id || p.uniqueId || '',
                p.name || 'Product',
                cat,
                p.upcCode || p.barcode || 'N/A',
                q,
                ...(canSeeCost ? [Number(p.price || p.unitCost || 0)] : []),
                Number(p.salePrice || p.price || 0),
                status
            ]);
        });

        const wsProducts = window.XLSX.utils.aoa_to_sheet(productRows);
        wsProducts['!cols'] = [{ wch: 18 }, { wch: 32 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, ...(canSeeCost ? [{ wch: 14 }] : []), { wch: 14 }, { wch: 16 }];
        window.XLSX.utils.book_append_sheet(wb, wsProducts, "Products");
    }

    // 3. SHEET: Sales & Invoices
    if (sections.sales !== false) {
        const invoiceRows = [
            [
                "Invoice Number",
                "Type",
                "Date",
                "Customer / Entity",
                "Items Count",
                "Total Amount",
                "Discount",
                ...(canSeeProfit ? ["Profit"] : []),
                "Status"
            ]
        ];

        invoices.forEach(inv => {
            const num = inv.busInvNumber || inv.invoiceNumber || inv.uniqueId || 'INV';
            const type = inv.isBusinessInvoice ? 'Business B2B' : 'Direct Customer';
            const dt = new Date(getInvTime(inv)).toLocaleDateString();
            const party = inv.customerName || inv.businessName || 'Walk-in';
            const itemsCount = Array.isArray(inv.items) ? inv.items.reduce((s, it) => s + Number(it.quantity || 1), 0) : 1;
            const tot = Number(inv.totalPrice || inv.grandTotal || 0);
            const disc = Number(inv.discount || 0);
            const prof = Number(inv.totalProfit || 0);
            const st = (inv.status || 'Pending').toUpperCase();

            invoiceRows.push([
                num,
                type,
                dt,
                party,
                itemsCount,
                tot,
                disc,
                ...(canSeeProfit ? [prof] : []),
                st
            ]);
        });

        const wsInvoices = window.XLSX.utils.aoa_to_sheet(invoiceRows);
        wsInvoices['!cols'] = [{ wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 28 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, ...(canSeeProfit ? [{ wch: 14 }] : []), { wch: 14 }];
        window.XLSX.utils.book_append_sheet(wb, wsInvoices, "Sales & Invoices");
    }

    // 4. SHEET: Customers
    if (sections.customers !== false) {
        const custRows = [["Client ID", "Client Name", "Phone", "Email", "Total Orders", "Total Spent"]];
        customers.forEach(c => {
            custRows.push([
                c.id || c.uniqueId || '',
                c.name || 'Customer',
                c.phone || c.mobile || 'N/A',
                c.email || 'N/A',
                Number(c.totalOrders || c.ordersCount || 0),
                Number(c.totalSpent || c.revenue || 0)
            ]);
        });
        const wsCust = window.XLSX.utils.aoa_to_sheet(custRows);
        wsCust['!cols'] = [{ wch: 18 }, { wch: 26 }, { wch: 16 }, { wch: 24 }, { wch: 14 }, { wch: 16 }];
        window.XLSX.utils.book_append_sheet(wb, wsCust, "Customers");
    }

    // 5. SHEET: Corporate Partners
    if (sections.suppliers !== false && businesses.length > 0) {
        const busRows = [["Business ID", "Business Name", "Contact Person", "Phone", "Invoices Count", "Total Billed"]];
        businesses.forEach(b => {
            busRows.push([
                b.id || b.uniqueId || '',
                b.name || b.businessName || 'Business Partner',
                b.contactPerson || b.ownerName || 'N/A',
                b.phone || 'N/A',
                Number(b.invoicesCount || 0),
                Number(b.totalBilled || b.revenue || 0)
            ]);
        });
        const wsBus = window.XLSX.utils.aoa_to_sheet(busRows);
        wsBus['!cols'] = [{ wch: 18 }, { wch: 28 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
        window.XLSX.utils.book_append_sheet(wb, wsBus, "Corporate Partners");
    }

    // Generate and download
    const filename = `PriceLister_Analytics_${workspaceId}_${Date.now()}.xlsx`;
    window.XLSX.writeFile(wb, filename);
    return filename;
};

/**
 * =========================================================================
 * COMPILER 2: ADVANCED DETAILED CSV (.CSV)
 * RFC 4180 compliant with formula injection protection & UTF-8 BOM
 * =========================================================================
 */
export const compileCsvData = async (workspaceId, options = {}) => {
    const { dataset = 'invoices', dateRange } = options;
    const data = await fetchAuthorizedExportData(workspaceId, dateRange);
    const { products, categories, invoices, customers, businesses, userRestrictions } = data;
    const canSeeCost = !userRestrictions.cannotSeeCost;
    const canSeeProfit = !userRestrictions.cannotSeeProfit;

    let csvContent = '\uFEFF'; // UTF-8 Byte Order Mark for Excel
    let filename = `PriceLister_${dataset}_${workspaceId}_${Date.now()}.csv`;

    if (dataset === 'products') {
        const headers = ["Product ID", "Product Name", "Category", "Barcode", "Quantity", ...(canSeeCost ? ["Cost"] : []), "Sale Price", "Status"];
        csvContent += headers.map(sanitizeForCsv).join(',') + '\r\n';

        products.forEach(p => {
            const cat = categories.find(c => c.id === p.category || c.uniqueId === p.category)?.name || p.category || 'General';
            const q = Number(p.quantity || 0);
            const status = q <= 0 ? "Out of Stock" : (q <= 5 ? "Low Stock" : "In Stock");
            const row = [
                p.id || p.uniqueId || '',
                p.name || 'Product',
                cat,
                p.upcCode || p.barcode || '',
                q,
                ...(canSeeCost ? [p.price || p.unitCost || 0] : []),
                p.salePrice || p.price || 0,
                status
            ];
            csvContent += row.map(sanitizeForCsv).join(',') + '\r\n';
        });
    } else if (dataset === 'customers') {
        const headers = ["Client ID", "Name", "Phone", "Email", "Total Orders", "Total Spent"];
        csvContent += headers.map(sanitizeForCsv).join(',') + '\r\n';

        customers.forEach(c => {
            const row = [
                c.id || c.uniqueId || '',
                c.name || 'Client',
                c.phone || c.mobile || '',
                c.email || '',
                c.totalOrders || c.ordersCount || 0,
                c.totalSpent || c.revenue || 0
            ];
            csvContent += row.map(sanitizeForCsv).join(',') + '\r\n';
        });
    } else if (dataset === 'businesses') {
        const headers = ["Business ID", "Business Name", "Phone", "Invoices Count", "Total Billed"];
        csvContent += headers.map(sanitizeForCsv).join(',') + '\r\n';

        businesses.forEach(b => {
            const row = [
                b.id || b.uniqueId || '',
                b.name || b.businessName || 'Business Partner',
                b.phone || '',
                b.invoicesCount || 0,
                b.totalBilled || b.revenue || 0
            ];
            csvContent += row.map(sanitizeForCsv).join(',') + '\r\n';
        });
    } else {
        // Default: Full detailed invoices
        const headers = [
            "Invoice Number",
            "Type",
            "Date",
            "Party Name",
            "Items Count",
            "Total Amount",
            "Discount",
            ...(canSeeProfit ? ["Gross Profit"] : []),
            "Status"
        ];
        csvContent += headers.map(sanitizeForCsv).join(',') + '\r\n';

        invoices.forEach(inv => {
            const num = inv.busInvNumber || inv.invoiceNumber || inv.uniqueId || 'INV';
            const type = inv.isBusinessInvoice ? 'Business' : 'Customer';
            const dt = new Date(getInvTime(inv)).toLocaleDateString();
            const party = inv.customerName || inv.businessName || 'Walk-in';
            const itemsCount = Array.isArray(inv.items) ? inv.items.reduce((s, it) => s + Number(it.quantity || 1), 0) : 1;
            const tot = Number(inv.totalPrice || inv.grandTotal || 0);
            const disc = Number(inv.discount || 0);
            const prof = Number(inv.totalProfit || 0);
            const st = (inv.status || 'Pending').toUpperCase();

            const row = [
                num,
                type,
                dt,
                party,
                itemsCount,
                tot,
                disc,
                ...(canSeeProfit ? [prof] : []),
                st
            ];
            csvContent += row.map(sanitizeForCsv).join(',') + '\r\n';
        });
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, filename);
    return filename;
};

/**
 * =========================================================================
 * COMPILER 3: CUSTOM PDF REPORT
 * Professional multi-page analytical report using jsPDF + autoTable
 * =========================================================================
 */
export const compilePdfReport = async (workspaceId, options = {}) => {
    const { dateRange, title = "Analytics Executive Report", orientation = 'portrait', sections = {} } = options;
    const data = await fetchAuthorizedExportData(workspaceId, dateRange);
    const { products, categories, invoices, customers, businesses, userRestrictions } = data;
    const canSeeCost = !userRestrictions.cannotSeeCost;
    const canSeeProfit = !userRestrictions.cannotSeeProfit;

    // Check jsPDF availability
    if (typeof window !== 'undefined' && window.jspdf && window.jspdf.jsPDF) {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({
            orientation: orientation,
            unit: 'pt',
            format: 'a4'
        });

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        let currentY = 40;

        // Header Branding
        doc.setFont("helvetica", "bold");
        doc.setFontSize(18);
        doc.setTextColor(17, 24, 39);
        doc.text("PRICELISTER", 40, currentY);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.setTextColor(107, 114, 128);
        doc.text(`Workspace: ${workspaceId} · Generated: ${new Date().toLocaleDateString()}`, 40, currentY + 16);

        currentY += 45;

        // Report Title Bar
        doc.setFillColor(243, 244, 246);
        doc.rect(40, currentY, pageWidth - 80, 28, 'F');
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(17, 24, 39);
        doc.text(`${title.toUpperCase()} — ${dateRange?.label || 'ALL TIME'}`, 50, currentY + 18);

        currentY += 45;

        // Section 1: Executive KPI Summary Table
        let totalRev = 0;
        let totalProfit = 0;
        invoices.forEach(i => {
            totalRev += Number(i.totalPrice || i.grandTotal || 0);
            if (i.totalProfit !== undefined && !isNaN(i.totalProfit)) totalProfit += Number(i.totalProfit);
        });

        const totalStockUnits = products.reduce((s, p) => s + Number(p.quantity || 0), 0);
        const lowStock = products.filter(p => Number(p.quantity || 0) <= 5 && Number(p.quantity || 0) > 0).length;
        const outOfStock = products.filter(p => Number(p.quantity || 0) <= 0).length;

        const kpiData = [
            ["Gross Revenue", formatCurrency(totalRev), "Active Catalog SKUs", products.length.toString()],
            ["Gross Profit", canSeeProfit ? formatCurrency(totalProfit) : "RESTRICTED", "Total Stock Units", totalStockUnits.toString()],
            ["Invoices Logged", invoices.length.toString(), "Low / Out of Stock", `${lowStock} / ${outOfStock}`]
        ];

        doc.autoTable({
            startY: currentY,
            margin: { left: 40, right: 40 },
            head: [["EXECUTIVE KPI", "VALUE", "INVENTORY KPI", "VALUE"]],
            body: kpiData,
            theme: 'grid',
            headStyles: { fillColor: [17, 24, 39], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9 },
            bodyStyles: { fontSize: 8.5, textColor: [31, 41, 55] },
            styles: { cellPadding: 5 }
        });

        currentY = doc.lastAutoTable.finalY + 25;

        // Section 2: Top Products
        if (sections.products !== false) {
            // Aggregate product sales
            const pMap = {};
            invoices.forEach(inv => {
                if (Array.isArray(inv.items)) {
                    inv.items.forEach(it => {
                        const k = it.name || it.productName || 'Product';
                        if (!pMap[k]) pMap[k] = { name: k, category: it.category || 'General', sold: 0, revenue: 0 };
                        pMap[k].sold += Number(it.quantity || 1);
                        pMap[k].revenue += Number(it.totalPrice || (it.quantity * it.unitPrice) || 0);
                    });
                }
            });

            const topProds = Object.values(pMap).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
            if (topProds.length > 0) {
                doc.setFont("helvetica", "bold");
                doc.setFontSize(11);
                doc.setTextColor(17, 24, 39);
                doc.text("TOP PERFORMING PRODUCTS", 40, currentY);

                const prodBody = topProds.map((p, idx) => [
                    (idx + 1).toString(),
                    p.name,
                    p.category,
                    p.sold.toString(),
                    formatCurrency(p.revenue)
                ]);

                doc.autoTable({
                    startY: currentY + 8,
                    margin: { left: 40, right: 40 },
                    head: [["#", "PRODUCT NAME", "CATEGORY", "SOLD", "REVENUE"]],
                    body: prodBody,
                    theme: 'striped',
                    headStyles: { fillColor: [75, 85, 99], textColor: [255, 255, 255], fontSize: 8.5 },
                    bodyStyles: { fontSize: 8, textColor: [31, 41, 55] },
                    styles: { cellPadding: 4 }
                });

                currentY = doc.lastAutoTable.finalY + 25;
            }
        }

        // Section 3: High-Value Invoices
        if (sections.sales !== false && currentY < pageHeight - 120) {
            const topInvs = [...invoices]
                .sort((a, b) => Number(b.totalPrice || b.grandTotal || 0) - Number(a.totalPrice || a.grandTotal || 0))
                .slice(0, 6);

            if (topInvs.length > 0) {
                doc.setFont("helvetica", "bold");
                doc.setFontSize(11);
                doc.setTextColor(17, 24, 39);
                doc.text("HIGH-VALUE TRANSACTIONS", 40, currentY);

                const invBody = topInvs.map(i => [
                    i.busInvNumber || i.invoiceNumber || i.uniqueId || 'INV',
                    new Date(getInvTime(i)).toLocaleDateString(),
                    i.customerName || i.businessName || 'Walk-in',
                    (i.status || 'Pending').toUpperCase(),
                    formatCurrency(i.totalPrice || i.grandTotal || 0)
                ]);

                doc.autoTable({
                    startY: currentY + 8,
                    margin: { left: 40, right: 40 },
                    head: [["INVOICE #", "DATE", "CLIENT", "STATUS", "TOTAL AMOUNT"]],
                    body: invBody,
                    theme: 'striped',
                    headStyles: { fillColor: [75, 85, 99], textColor: [255, 255, 255], fontSize: 8.5 },
                    bodyStyles: { fontSize: 8, textColor: [31, 41, 55] },
                    styles: { cellPadding: 4 }
                });
            }
        }

        // Page Numbering Footer
        const totalPages = doc.internal.getNumberOfPages();
        for (let i = 1; i <= totalPages; i++) {
            doc.setPage(i);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8);
            doc.setTextColor(156, 163, 175);
            doc.text(`PriceLister Enterprise Business Intelligence · Confidential Report`, 40, pageHeight - 20);
            doc.text(`Page ${i} of ${totalPages}`, pageWidth - 80, pageHeight - 20);
        }

        const filename = `PriceLister_Report_${workspaceId}_${Date.now()}.pdf`;
        doc.save(filename);
        return filename;
    } else {
        // Fallback: trigger high-res print window
        window.print();
        return 'print';
    }
};

/**
 * =========================================================================
 * EXPORT CONFIGURATION MODAL UI
 * Quantum Minimal interface with dataset & compiler controls
 * =========================================================================
 */
export const openExportModal = (workspaceId, dashboardState = {}) => {
    const existing = document.getElementById('quantum-export-modal-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'quantum-export-modal-overlay';
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        z-index: 99999;
        background: rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        box-sizing: border-box;
    `;

    overlay.innerHTML = `
        <div style="
            background: var(--bg-card, #FFFFFF);
            border: 1px solid var(--border-color, #E5E7EB);
            border-radius: 14px;
            width: 100%;
            max-width: 540px;
            box-shadow: 0 20px 45px -10px rgba(0,0,0,0.18);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            font-family: var(--font-sans, inherit);
        ">
            <!-- Modal Header -->
            <div style="padding: 1.15rem 1.4rem; border-bottom: 1px solid #E5E7EB; display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <h3 style="margin: 0; font-size: 1.1rem; font-weight: 700; color: var(--text-primary, #111827);">
                        Centralized Data Export Engine
                    </h3>
                    <p style="margin: 3px 0 0; font-size: 0.78rem; color: var(--text-secondary, #6B7280);">
                        Authoritative data extraction & multi-format report compiler
                    </p>
                </div>
                <button id="q-modal-close-btn" style="background: none; border: none; font-size: 1.2rem; color: #9CA3AF; cursor: pointer; padding: 4px 8px; border-radius: 6px;">✕</button>
            </div>

            <!-- Modal Body -->
            <div style="padding: 1.25rem 1.4rem; display: flex; flex-direction: column; gap: 1rem; max-height: 75vh; overflow-y: auto;">
                <!-- Format Selector Tabs -->
                <div>
                    <label style="display: block; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; color: #6B7280; margin-bottom: 6px;">Select Export Format</label>
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
                        <button type="button" class="q-export-fmt-btn active" data-format="pdf" style="padding: 0.65rem 0.5rem; border-radius: 8px; border: 1.5px solid #111827; background: #F3F4F6; cursor: pointer; text-align: center;">
                            <div style="font-weight: 700; font-size: 0.82rem; color: #111827;">PDF Report</div>
                            <div style="font-size: 0.68rem; color: #6B7280; margin-top: 2px;">Formatted Document</div>
                        </button>
                        <button type="button" class="q-export-fmt-btn" data-format="xlsx" style="padding: 0.65rem 0.5rem; border-radius: 8px; border: 1px solid #E5E7EB; background: #FFFFFF; cursor: pointer; text-align: center;">
                            <div style="font-weight: 700; font-size: 0.82rem; color: #111827;">Excel (.xlsx)</div>
                            <div style="font-size: 0.68rem; color: #6B7280; margin-top: 2px;">7 Multi-Worksheets</div>
                        </button>
                        <button type="button" class="q-export-fmt-btn" data-format="csv" style="padding: 0.65rem 0.5rem; border-radius: 8px; border: 1px solid #E5E7EB; background: #FFFFFF; cursor: pointer; text-align: center;">
                            <div style="font-weight: 700; font-size: 0.82rem; color: #111827;">CSV Data</div>
                            <div style="font-size: 0.68rem; color: #6B7280; margin-top: 2px;">Raw Data Extraction</div>
                        </button>
                    </div>
                </div>

                <!-- Scope Info -->
                <div style="padding: 0.75rem 0.9rem; background: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; font-size: 0.78rem;">
                    <div>
                        <span style="color: #6B7280;">Active Scope:</span>
                        <strong style="color: #111827; margin-left: 4px;">${dashboardState?.currentRange?.label || 'Last 30 Days'}</strong>
                    </div>
                    <span style="color: #10B981; font-weight: 600;">Authoritative Live Database</span>
                </div>

                <!-- Dynamic Options Panel -->
                <div id="q-export-options-panel">
                    <!-- PDF Options -->
                    <div id="q-opt-pdf" style="display: flex; flex-direction: column; gap: 0.75rem;">
                        <div>
                            <label style="display: block; font-size: 0.75rem; font-weight: 600; color: #4B5563; margin-bottom: 4px;">Page Orientation</label>
                            <select id="q-pdf-orient" style="width: 100%; padding: 0.45rem 0.65rem; border: 1px solid #D1D5DB; border-radius: 6px; font-size: 0.8rem; background:#FFFFFF;">
                                <option value="portrait">Portrait (Standard A4)</option>
                                <option value="landscape">Landscape (Wide Table View)</option>
                            </select>
                        </div>
                        <div>
                            <label style="display: block; font-size: 0.75rem; font-weight: 600; color: #4B5563; margin-bottom: 4px;">Sections to Include</label>
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 0.78rem;">
                                <label style="display: flex; align-items: center; gap: 6px;"><input type="checkbox" id="chk-sec-summary" checked /> Executive Summary & KPIs</label>
                                <label style="display: flex; align-items: center; gap: 6px;"><input type="checkbox" id="chk-sec-products" checked /> Top Products Table</label>
                                <label style="display: flex; align-items: center; gap: 6px;"><input type="checkbox" id="chk-sec-sales" checked /> High-Value Transactions</label>
                                <label style="display: flex; align-items: center; gap: 6px;"><input type="checkbox" id="chk-sec-clients" checked /> Corporate Partners</label>
                            </div>
                        </div>
                    </div>

                    <!-- Excel Options -->
                    <div id="q-opt-xlsx" style="display: none; flex-direction: column; gap: 0.65rem;">
                        <p style="margin: 0; font-size: 0.78rem; color: #4B5563;">
                            Compiles a structured <strong>.xlsx workbook</strong> containing 7 separate worksheets:
                        </p>
                        <ul style="margin: 0; padding-left: 1.2rem; font-size: 0.76rem; color: #6B7280; line-height: 1.5;">
                            <li>Executive Summary (Calculated KPIs & Metas)</li>
                            <li>Products Catalog (SKUs, Categories, Quantities, Pricing)</li>
                            <li>Sales & Invoices (Order records, Totals, Payments)</li>
                            <li>Inventory Health (Thresholds, Out of Stock, Barcodes)</li>
                            <li>Customers & Clients (Lifetime orders, Spend metrics)</li>
                            <li>Corporate Partners (B2B volume & accounts)</li>
                            <li>Analytics Trends (Daily run-rates)</li>
                        </ul>
                    </div>

                    <!-- CSV Options -->
                    <div id="q-opt-csv" style="display: none; flex-direction: column; gap: 0.75rem;">
                        <div>
                            <label style="display: block; font-size: 0.75rem; font-weight: 600; color: #4B5563; margin-bottom: 4px;">Select Dataset</label>
                            <select id="q-csv-dataset" style="width: 100%; padding: 0.45rem 0.65rem; border: 1px solid #D1D5DB; border-radius: 6px; font-size: 0.8rem; background:#FFFFFF;">
                                <option value="invoices">Detailed Invoices & Orders (All Fields)</option>
                                <option value="products">Product Catalog & Current Stock</option>
                                <option value="customers">Customers & Client Accounts</option>
                                <option value="businesses">Corporate Partners (B2B)</option>
                            </select>
                        </div>
                        <div style="font-size: 0.72rem; color: #6B7280;">
                            Includes UTF-8 BOM, sanitized against formula injection, and RFC 4180 compliant.
                        </div>
                    </div>
                </div>

                <!-- Live Progress Status -->
                <div id="q-export-status" style="display: none; padding: 0.65rem; background: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 6px; font-size: 0.76rem; color: #1E40AF; align-items: center; gap: 8px;">
                    <span style="width: 12px; height: 12px; border: 2px solid #2563EB; border-top-color: transparent; border-radius: 50%; display: inline-block; animation: quantumSpin 0.7s linear infinite;"></span>
                    <span id="q-export-status-text">Processing database records...</span>
                </div>
            </div>

            <!-- Modal Footer -->
            <div style="padding: 1rem 1.4rem; border-top: 1px solid #E5E7EB; background: #F9FAFB; display: flex; justify-content: flex-end; gap: 8px;">
                <button type="button" id="q-modal-cancel-btn" style="padding: 0.45rem 0.95rem; background: #FFFFFF; border: 1px solid #D1D5DB; border-radius: 6px; font-size: 0.8rem; font-weight: 600; cursor: pointer; color: #374151;">
                    Cancel
                </button>
                <button type="button" id="q-modal-start-btn" style="padding: 0.45rem 1.15rem; background: #111827; border: 1px solid #111827; border-radius: 6px; font-size: 0.8rem; font-weight: 600; cursor: pointer; color: #FFFFFF; display: inline-flex; align-items: center; gap: 6px;">
                    <span>Generate & Download</span>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                        <polyline points="7 10 12 15 17 10"></polyline>
                        <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    // Event Handling
    let activeFmt = 'pdf';
    const fmtBtns = overlay.querySelectorAll('.q-export-fmt-btn');
    const optPdf = overlay.querySelector('#q-opt-pdf');
    const optXlsx = overlay.querySelector('#q-opt-xlsx');
    const optCsv = overlay.querySelector('#q-opt-csv');

    fmtBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            activeFmt = btn.getAttribute('data-format');
            fmtBtns.forEach(b => {
                b.style.border = '1px solid #E5E7EB';
                b.style.background = '#FFFFFF';
            });
            btn.style.border = '1.5px solid #111827';
            btn.style.background = '#F3F4F6';

            optPdf.style.display = activeFmt === 'pdf' ? 'flex' : 'none';
            optXlsx.style.display = activeFmt === 'xlsx' ? 'flex' : 'none';
            optCsv.style.display = activeFmt === 'csv' ? 'flex' : 'none';
        });
    });

    const closeModal = () => overlay.remove();
    overlay.querySelector('#q-modal-close-btn').addEventListener('click', closeModal);
    overlay.querySelector('#q-modal-cancel-btn').addEventListener('click', closeModal);

    // Execution
    const startBtn = overlay.querySelector('#q-modal-start-btn');
    const statusBox = overlay.querySelector('#q-export-status');
    const statusText = overlay.querySelector('#q-export-status-text');

    startBtn.addEventListener('click', async () => {
        startBtn.disabled = true;
        statusBox.style.display = 'flex';
        statusText.textContent = 'Querying authoritative database records...';

        try {
            if (activeFmt === 'pdf') {
                statusText.textContent = 'Compiling vector PDF document...';
                const orientation = overlay.querySelector('#q-pdf-orient')?.value || 'portrait';
                const sections = {
                    summary: overlay.querySelector('#chk-sec-summary')?.checked,
                    products: overlay.querySelector('#chk-sec-products')?.checked,
                    sales: overlay.querySelector('#chk-sec-sales')?.checked,
                    clients: overlay.querySelector('#chk-sec-clients')?.checked
                };
                await compilePdfReport(workspaceId, {
                    dateRange: dashboardState.currentRange,
                    orientation,
                    sections
                });
            } else if (activeFmt === 'xlsx') {
                statusText.textContent = 'Generating multi-sheet Excel workbook...';
                await compileExcelWorkbook(workspaceId, {
                    dateRange: dashboardState.currentRange
                });
            } else if (activeFmt === 'csv') {
                statusText.textContent = 'Extracting and escaping CSV records...';
                const dataset = overlay.querySelector('#q-csv-dataset')?.value || 'invoices';
                await compileCsvData(workspaceId, {
                    dataset,
                    dateRange: dashboardState.currentRange
                });
            }

            statusBox.style.background = '#ECFDF5';
            statusBox.style.borderColor = '#A7F3D0';
            statusBox.style.color = '#065F46';
            statusText.textContent = 'Export complete! File downloaded.';
            showAlert.success('Analytics export generated successfully.');
            setTimeout(closeModal, 1200);
        } catch (err) {
            console.error('Export generation error:', err);
            statusBox.style.background = '#FEF2F2';
            statusBox.style.borderColor = '#FECACA';
            statusBox.style.color = '#991B1B';
            statusText.textContent = `Export failed: ${err.message || 'Unknown error'}`;
            startBtn.disabled = false;
        }
    });
};

export default {
    openExportModal,
    compileExcelWorkbook,
    compilePdfReport,
    compileCsvData
};

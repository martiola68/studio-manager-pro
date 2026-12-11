export function CalendarioMasterGraficaEnhancer() {
  return (
    <style jsx global>{`
      main.calendario-master-page {
        background: rgb(241 245 249);
        min-height: 0 !important;
        overflow: hidden !important;
      }
      .calendario-master-page .calendario-heading {
        border: 1px solid rgb(186 230 253);
        border-radius: 8px;
        background: rgb(248 250 252);
        padding: 8px 14px;
        min-width: 0;
      }
      .calendario-master-page .calendario-heading h1 {
        font-size: 1.5rem !important;
        line-height: 1.8rem !important;
        color: rgb(15 23 42) !important;
      }
      .calendario-master-page .calendario-heading p {
        margin-top: 2px !important;
        font-size: 0.875rem !important;
        color: rgb(100 116 139) !important;
      }
      .calendario-master-page .calendario-heading button { flex-shrink: 0; }
      .calendario-master-page .calendario-summary > div {
        margin: 0 !important;
        min-width: 0;
        border: 1px solid rgb(186 230 253) !important;
        border-radius: 8px !important;
        background: white !important;
        box-shadow: none !important;
      }
      .calendario-master-page .calendario-summary > div > div:first-child {
        padding: 9px 12px 4px !important;
      }
      .calendario-master-page .calendario-summary > div > div:last-child {
        padding: 0 12px 9px !important;
      }
      .calendario-master-page .calendario-summary > div:nth-child(1) { border-left: 4px solid rgb(3 105 161) !important; }
      .calendario-master-page .calendario-summary > div:nth-child(2) { border-left: 4px solid rgb(220 38 38) !important; }
      .calendario-master-page .calendario-summary > div:nth-child(3) { border-left: 4px solid rgb(234 88 12) !important; }
      .calendario-master-page .calendario-summary > div:nth-child(4) { border-left: 4px solid rgb(202 138 4) !important; }
      .calendario-master-page .calendario-summary svg { flex-shrink: 0; }
      .calendario-master-page .calendario-filter {
        border: 1px solid rgb(186 230 253);
        border-radius: 8px;
        background: rgb(248 250 252);
        padding: 6px 12px;
      }
      .calendario-master-page .calendario-filter button { height: 34px; background: white; border-color: rgb(203 213 225); }
      .calendario-master-page .calendario-table-card {
        border: 1px solid rgb(186 230 253) !important;
        border-radius: 8px !important;
        background: white !important;
        box-shadow: none !important;
      }
      .calendario-master-page .calendario-table-scroll { max-height: none !important; }
      .calendario-master-page table thead,
      .calendario-master-page table thead tr,
      .calendario-master-page table thead th {
        background: rgb(71 85 105) !important;
        color: white !important;
        border-color: rgb(100 116 139) !important;
      }
      .calendario-master-page table thead { position: sticky; top: 0; z-index: 30; }
      .calendario-master-page table th,
      .calendario-master-page table td { padding-top: 8px !important; padding-bottom: 8px !important; }
      .calendario-master-page table tbody tr:hover { background: rgb(240 249 255) !important; }
      .calendario-master-page table tbody td:first-child { font-weight: 600; }
      @media (max-width: 680px) {
        .calendario-master-page .calendario-summary { gap: 4px !important; }
        .calendario-master-page .calendario-summary > div > div:first-child { padding: 6px 5px 3px !important; font-size: 10px !important; }
        .calendario-master-page .calendario-summary > div > div:last-child { padding: 0 5px 6px !important; }
        .calendario-master-page .calendario-summary [class*="text-sm"] { font-size: 10px !important; line-height: 1.2 !important; overflow-wrap: anywhere; }
        .calendario-master-page .calendario-summary svg { display: none; }
        .calendario-master-page .calendario-heading { flex-wrap: wrap; }
      }
    `}</style>
  );
}

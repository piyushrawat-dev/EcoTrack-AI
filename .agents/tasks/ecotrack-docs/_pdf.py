import pypdf
base = r'C:\Users\Piyush_Rawat\Downloads\EcoTrack AI\Internship PPT\\'
out = open(r'C:\Users\Piyush_Rawat\Downloads\EcoTrack AI\.agents\tasks\ecotrack-docs\_pdf.txt', 'w', encoding='utf-8')
for f in ['internship table of content format.pdf', 'Offer Letter.pdf', 'Piyush_Rawat_Certificate.pdf', 'Internship Report - Piyush Rawat.pdf']:
    r = pypdf.PdfReader(base + f)
    out.write('===== %s pages=%d\n' % (f, len(r.pages)))
    n = 3 if 'Report' in f else 10
    for i, p in enumerate(r.pages[:n]):
        out.write('--- page %d\n%s\n' % (i + 1, p.extract_text()))

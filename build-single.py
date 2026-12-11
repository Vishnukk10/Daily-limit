"""Makes DailyLimit.html: the whole app in one file that opens with a double-click."""
import base64, pathlib, re

root = pathlib.Path(__file__).resolve().parent
read = lambda name: (root / name).read_text(encoding='utf-8')

def module(name, var):
    code = read(f'js/{name}.js')
    exports = re.findall(r'^export (?:const|function) (\w+)', code, re.M)
    code = re.sub(r'^export ', '', code, flags=re.M)
    return f'const {var} = (() => {{\n{code}\nreturn {{ {", ".join(exports)} }};\n}})();\n'

app = re.sub(r"^import \{(.*?)\} from '\./(\w+)\.js';$", lambda m: f'const {{{m[1]}}} = {m[2]}Module;', read('js/app.js'), flags=re.M)
app = app.replace("if ('serviceWorker' in navigator)", "if (location.protocol !== 'file:' && 'serviceWorker' in navigator)")
script = module('engine', 'engineModule') + module('store', 'storeModule') + module('calc', 'calcModule') + module('icons', 'iconsModule') + module('insights', 'insightsModule') + module('backup', 'backupModule') + f'(() => {{\n{app}\n}})();'

icon = base64.b64encode((root / 'icons/icon-192.png').read_bytes()).decode()
html = read('index.html')
html = re.sub(r'\s*<meta http-equiv="Content-Security-Policy"[^>]*>', '', html)
html = re.sub(r'\s*<link rel="(manifest|apple-touch-icon|icon)"[^>]*>', '', html)
html = html.replace('<link rel="stylesheet" href="styles.css">', f'<link rel="icon" href="data:image/png;base64,{icon}">\n  <style>\n{read("styles.css")}</style>')
html = re.sub(r'\s*<script src="js/open-help.js"></script>', '', html)
tag = '<script type="module" src="js/app.js"></script>'
assert tag in html
html = html.replace(tag, f'<script>\n{script}\n</script>')
(root / 'DailyLimit.html').write_text(html, encoding='utf-8')

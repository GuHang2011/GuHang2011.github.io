/**
 * 在空目录中复制此文件，执行下面两条命令。发布时只复制生成的三个文件和此脚本。
 * Rebuild in a clean directory containing a copy of this file.
 *
 * npm install --ignore-scripts --no-audit --no-fund --save-exact echarts@6.1.0 esbuild@0.28.2
 * node rebuild.mjs
 *
 * Apache ECharts 6.1.0 pins zrender 6.1.0 and tslib 2.3.0.
 * The browser uses only echarts.mjs. Keep LICENSE.txt and NOTICE.txt alongside it.
 */
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const source = `
  import { use, init } from 'echarts/core';
  import { LineChart } from 'echarts/charts';
  import { GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
  import { SVGRenderer } from 'echarts/renderers';

  use([LineChart, GridComponent, MarkLineComponent, TooltipComponent, SVGRenderer]);
  export { init };
`;

await build({
  stdin: { contents: source, resolveDir: process.cwd(), loader: 'js' },
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  bundle: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: { js: '/*! Custom SVG line bundle. Apache ECharts 6.1.0, zrender 6.1.0, tslib 2.3.0. See NOTICE.txt and LICENSE.txt. */' },
  outfile: 'echarts.mjs'
});

const read = path => readFile('node_modules/' + path, 'utf8');
const licenses = [];
for (const path of ['echarts/LICENSE', 'echarts/licenses/LICENSE-d3', 'zrender/LICENSE', 'tslib/LICENSE.txt']) {
  licenses.push('----- ' + path + ' -----\n\n' + await read(path));
}
await writeFile('LICENSE.txt', licenses.join('\n\n'));
await writeFile('NOTICE.txt', await read('echarts/NOTICE') + '\n' + await read('tslib/CopyrightNotice.txt'));

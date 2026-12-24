const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

// Freeze the already shipped preview helpers, not the worker's staging tree.
const baseline = new Map(Object.entries({
  'references.json': '76bd220d59610e56188864a9bc43667fdea7d2c24e3d0185afe7ff10f7380c26',
  'library-view.cjs': 'e129a4d380bf5af81e80734774fea8a74f67b76f3e6e5662e79e33691b26db30',
  'library.cjs': '9de46c6f0e9e8a38b37117e3b390f5e58941479daee31e135537b17e5d9d607d',
  'minimap.cjs': '2bea22929ad79f7cfed9a41ed847e85b33c85fd94d0e2d84dba4873dd79f87ab',
  'sheet.cjs': '678e29d65cfbafd7563d09e2d2fd95a86b0091787f0d1fbe66545296695e2ca7',
  'kit.cjs': 'f479af042eeee7ae6dfa9d2e34b4e7399e34634ecc810b8f9784e0af324df072',
  'devcore.cjs': '31855ed02541046bacdb184b68d60323eec0de19c429936d04d86dd502aae55d',
  'workbench.cjs': '252ae6512dc938359ce8e25401f28f5fe43402c85dee53f2065784ba15887eb7',
  'phone.cjs': '9620e7ffafac4d49485d45cd7ad12a4ee43f0c78a15447c76399a4c590a9e2a4',
  'design.cjs': '799700d95dba10b811a4d0aee974a423f116013e56ff9a1fcce97586bbe2ec05',
  'viewer.cjs': 'a72c93bb7db6f64a267c7d9f2bbae0e016ed3460dc8f47ec4edba6b14fb6037b',
  'devspace.cjs': 'a6b572ee5575f6cc1a39c492bf76662ee9cc219abe223d1e3056e9c285542c11',
  'samples.cjs': '28d75d001db02ed9129dd0317e4b048f435c45693475ae1f49976ada72310598',
  'compare.cjs': '8445e0490f74a3684174838dcf78f48cf46ba84f86a8b741185f95c0406ac854',
  'artifact.cjs': 'f0a7361ded1d332dc3e19564badffd609f411e9a1498099c4d8f67bab3184acd',
  'budget.cjs': '33212188021451296be69cf1220bab766d90aaf38f13f857e32aaf9b9a464150',
  'voice.cjs': '08f0d452cbf86586c9281cbb220f06d30ad510c2075c068830cc527a6712b122',
  'voice-say.cjs': 'b39799ce09edd86bc67b850f258f3881149ddf2833e335b3c148de9258027946',
  'voice-hear.cjs': 'b5cce0ee6c5103abdf3fe2c8a1dfa0e7e63f3fb1470484762834b04b9f6cfa25',
  'voice-worker.cjs': '060051eab83b08a53c5111c6302e05076ee7629e7ff79f837d3ac1d3c7dd7a1b',
  'voice-packs.json': '540bd52dcf8c310275152aa695d688ba99c846b592fb09a4797b456d203997e7',
  'guide.cjs': 'cd77e3a9c1d5ced347a664fdaffd12d3ce407dd4a50afd77fd9da5b6843eb43b',
  'adapt.cjs': 'ed6367a1795d7820e5bcb0d8f2610170f25158bf078f990c2a0518a4398ccfb9',
  'today.cjs': '0a046666505221a698b854c8ba9be7f998c878d53a1919fc7ee6d3afa507db8b',
  'parts.cjs': '226113c130bde75a4d353bb662da2e7b4eb1087c4bbc548159190f6a09dd1863',
  'part-three.cjs': '98b3f359248354344a8ceddde247223176aeb9177af619a37475b5b031e1cccd',
  'part-pdf-lib.cjs': '4ea48eca814453ab1c55980ab9e71420a737431f82444fb76710ae59314fe8b1',
  'atlas.cjs': '88b77c74416ea43ba1e1f158385c9186c1716895d84dca478350d37a5ce1eeab',
  'layout.cjs': 'e84420cc988d18e0841332014408256417e9e8a0d3ce841bf2153d0e764d1a5d',
  'recap.cjs': '2fab5e637bddbef7f5c163d87e524e5ed61bdb76dc784c23e2f2fab0952609a1',
  'triage.cjs': '995c3932c6a6298609dc14543fe84bbeabe484a6b045b507313e1de976b6bbe9',
  'textsafe.cjs': 'ea7a882f485cfbdb1aae4db1700eec13971f8a7fb6f808dc18c7bad9070f5678',
  'revision.cjs': 'ed1a900c718f5c5cc954b69dcacf54b28557129cbad671ed931a4c2cfcb6ccde',
  'signoff.cjs': '64376514372b5cbffdf0bb64e42981d8c465719a736ded0960fe03c7a0a8e941',
  'trace.cjs': '0c124fdb1f57d40406aea36dc5295da96e48d553025f641cb4bbff125ddc9370',
  'ckstore.cjs': 'ed9d121784b84761d95337bbbc19d520a503a23326adf4a32e4a611532cf4675',
  'reconcile.cjs': '3fce3a47c949ed40f00acc007b56af44bca5d40e47640047eda7f9b5106623e3',
  'recur.cjs': 'ad5f98a2d07943a60ff0ca45b10bd2f6085acb96c0d23673f36b5e71516db6ef',
  'recovery.cjs': '68166c35c1188ecc2e3d882fcb7952f497536f07484352726d058340d700bcc6',
  'desk.cjs': '785aabf9be0c978b6fdb6944768a97c202be4451e50e303d9d7b6708111c1bff',
  'engineering.cjs': '355949e4b518a2f76a8b7850128699c787525aa8ff7e08a32b2c9380bafea090',
  'workflow.cjs': '75dfa8c6421223802f4a3ad04e794f47162543790445989c5cd1a53d0bf8ac16',
  'planning.cjs': '4df0d73a0642bf9e8ad28706fead47266b16139606e7461bb1533d7d45d0cc19',
  'kicad-report.cjs': '7ece84049a253897634f2d932a91e4fce97cfc9b84bb41ba26420ef49cbd3aa8'
}));
module.exports = function checkInputs(meta, read = fs.readFileSync) {
  for (const file of Object.keys(meta.inputs)) {
    const absolute = path.resolve(file);
    const name = path.basename(absolute);
    const dir = path.dirname(absolute);
    const approved = absolute.startsWith(path.join(__dirname, 'node_modules') + path.sep) ||
      (dir === __dirname && (baseline.has(name) || name === 'main.js' || name === 'pdf.cjs' || name === 'planning.cjs' || name === 'kicad-report.cjs' || name === 'toolshelf.cjs'));
    if (!approved || path.relative(absolute, fs.realpathSync(absolute)) !== '') throw Error('Unapproved input: ' + file);
    if (dir === __dirname && baseline.has(name) && createHash('sha256').update(read(absolute)).digest('hex') !== baseline.get(name)) {
      throw Error('Review required: ' + name);
    }
  }
};

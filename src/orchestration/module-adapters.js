function makeMissingAdapter(stage, field) {
  return async function missingAdapter(input) {
    return {
      [field]: input,
      __adapterMeta: {
        status: 'ADAPTED',
        warnings: [`${stage} module is not injected; pass-through adapter used`],
        reasonCodes: [`${stage}_ADAPTER_USED`]
      }
    };
  };
}

function getStageRunner(dependencies, name, stage, field) {
  const module = dependencies && dependencies[name];
  if (module && typeof module.run === 'function') return { runner: module.run.bind(module), adapted: false };
  if (typeof module === 'function') return { runner: module, adapted: false };
  return { runner: makeMissingAdapter(stage, field), adapted: true };
}

function stripAdapterMeta(output) {
  if (!output || typeof output !== 'object') return { output, meta: {} };
  const cloned = JSON.parse(JSON.stringify(output));
  const meta = cloned.__adapterMeta || {};
  delete cloned.__adapterMeta;
  return { output: cloned, meta };
}

module.exports = { getStageRunner, stripAdapterMeta };

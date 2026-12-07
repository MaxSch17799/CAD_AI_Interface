import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { z } from "zod";
export const calculationInput = z
  .object({
    expression: z.string().trim().min(1).max(2000),
    variables: z
      .record(
        z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,30}$/),
        z.union([z.number().finite(), z.string().max(200)]),
      )
      .default({}),
  })
  .strict();
const source = String.raw`
const { parentPort, workerData } = require('node:worker_threads');
try {
  const {create, all} = require(workerData.module);
  const math = create(all, {number:'number', predictable:true});
  math.parse('0').compile().evaluate(new Map());
  parentPort.postMessage({ready:true});
  const funcs = new Set(['abs','sqrt','sin','cos','tan','asin','acos','atan','atan2','log','log10','exp','min','max','round','floor','ceil']);
  if(workerData.table){funcs.add('sum');funcs.add('mean');}
  const units = new Set(['mm','cm','m','km','um','in','ft','s','min','h','kg','g','N','kN','Pa','kPa','MPa','GPa','rad','deg','J','W','Hz','K','pi','e']);
  const scope = new Map();
  const evaluate = (text, variables) => {
    const node=typeof text==='string'?math.parse(text):text; let count=0;
    node.traverse(n=>{
      if(++count>(workerData.table?2500:300)) throw Error('Expression exceeds its node budget.');
      if(!['ConstantNode','SymbolNode','OperatorNode','FunctionNode','ParenthesisNode',...(workerData.table?['ArrayNode','ConditionalNode']:[])].includes(n.type)) throw Error('Only scalar arithmetic, units and listed functions are supported.');
      if(n.type==='ConstantNode' && !(typeof n.value==='number'&&Number.isFinite(n.value)) && !(workerData.table&&['string','boolean'].includes(typeof n.value))) throw Error('Only finite numeric constants are supported.');
      if(n.type==='FunctionNode' && (!n.fn.isSymbolNode || !funcs.has(n.fn.name))) throw Error('Function is not allowed.');
      if(n.type==='SymbolNode' && !units.has(n.name) && !funcs.has(n.name) && !variables.has(n.name)) throw Error('Unknown variable or unit: '+n.name);
      if(n.type==='OperatorNode' && !['+','-','*','/','^','%','to',...(workerData.table?['<','>','<=','>=','==','!=','and','or','not']:[])].includes(n.op)) throw Error('Operator is not allowed.');
    });
    const out=node.compile().evaluate(variables);
    if(typeof out==='number') { if(!Number.isFinite(out)) throw Error('Result is not finite.'); }
    else if(workerData.table&&['string','boolean'].includes(typeof out)){}
    else if(!out || !out.isUnit || !Number.isFinite(out.value)) throw Error('Result must be a finite scalar or physical unit.');
    return out;
  };
  for(const [key,value] of Object.entries(workerData.variables)) {
    if(units.has(key)||funcs.has(key)||['constructor','prototype','__proto__','import','evaluate','parse'].includes(key)) throw Error('Reserved variable name: '+key);
    scope.set(key,typeof value==='number'?value:evaluate(value,new Map()));
  }
  if(workerData.table) {
    const table=workerData.table, cache=new Map(), visiting=new Set();
    const addressParts=(address)=>{const m=/^([A-Z])([1-9][0-9]*)$/i.exec(address);if(!m)throw Error('Use A1 references within this table.');const r=Number(m[2])-1,c=m[1].toUpperCase().charCodeAt(0)-65;if(r>=table.rows.length||c>=table.columns.length)throw Error('Cell reference outside this table: '+address);return [r,c];};
    const normalize=(node)=>{
      if(node.type==='RangeNode'){
        if(!node.start?.isSymbolNode||!node.end?.isSymbolNode||node.step)throw Error('Use a bounded A1:B3 range.');
        const [r1,c1]=addressParts(node.start.name),[r2,c2]=addressParts(node.end.name),items=[];
        if(r1>r2||c1>c2)throw Error('Ranges must run top-left to bottom-right.');
        for(let r=r1;r<=r2;r++)for(let c=c1;c<=c2;c++)items.push(new math.SymbolNode(String.fromCharCode(65+c)+(r+1)));
        return new math.ArrayNode(items);
      }
      const mapped=node.map(child=>normalize(child));
      if(mapped.type==='FunctionNode'&&mapped.fn.isSymbolNode){
        const fn=mapped.fn.name.toLowerCase();
        if(fn==='if'){if(mapped.args.length!==3)throw Error('IF requires condition, true value and false value.');return new math.ConditionalNode(...mapped.args);}
        return new math.FunctionNode(new math.SymbolNode(fn==='average'?'mean':fn),mapped.args);
      }
      return mapped;
    };
    const formulaNode=(text)=>{
      const node=math.parse(text);let count=0;
      node.traverse(n=>{if(++count>300||!['ConstantNode','SymbolNode','OperatorNode','FunctionNode','ParenthesisNode','RangeNode'].includes(n.type))throw Error('Unsupported formula syntax. Use scalar arithmetic, A1 ranges and listed functions.');});
      return normalize(node);
    };
    const cell=(address)=>{
      address=address.toUpperCase(); if(cache.has(address))return cache.get(address);
      const match=/^([A-Z])([1-9][0-9]*)$/.exec(address);
      if(!match)throw Error('Unsupported cell reference: '+address);
      const row=Number(match[2])-1,col=match[1].charCodeAt(0)-65;
      if(row>=table.rows.length||col>=table.columns.length)throw Error('Cell reference is outside this table: '+address);
      if(visiting.has(address))throw Error('Circular formula dependency at '+address);
      visiting.add(address); const raw=table.rows[row][col]; let value;
      if(typeof raw==='number'||typeof raw==='boolean') value=raw;
      else if(raw&&typeof raw==='object'&&typeof raw.literal==='string')value=raw.literal;
      else if(typeof raw==='string' && raw.startsWith('=')) {
        class CellScope extends Map {has(key){return /^[A-Za-z][1-9][0-9]*$/.test(key)||super.has(key);}get(key){return /^[A-Za-z][1-9][0-9]*$/.test(key)?cell(key):super.get(key);}}
        value=evaluate(formulaNode(raw.slice(1)),new CellScope());
      }else if(typeof raw==='string'&&raw.trim()) value=evaluate(raw,new Map());
      else throw Error('Referenced cell is empty: '+address);
      visiting.delete(address);cache.set(address,value);return value;
    };
    const cells=table.rows.map((row,r)=>row.map((raw,c)=>{
      const address=String.fromCharCode(65+c)+(r+1);
      if(raw===null||raw==='')return {address,input:raw,status:'empty'};
      try {const value=cell(address);return {address,input:raw,status:raw&&typeof raw==='object'?'text':'calculated',result:typeof value==='string'?value:math.format(value,{precision:14})};}
      catch(e){visiting.clear();return {address,input:raw,status:typeof raw==='string'&&raw.startsWith('=')?'unsupported_or_error':'text',error:String(e.message||e)};}
    }));
    parentPort.postMessage({ok:true,cells});
  } else {
  const out=evaluate(workerData.expression,scope);
  parentPort.postMessage({ok:true,result:math.format(out,{precision:14}),unitBearing:!!out?.isUnit});
  }
} catch(e) { parentPort.postMessage({ok:false,error:String(e.message||e)}); }
`;
/** A disposable worker bounds both parsing/evaluation and library initialization. */
export async function calculate(
  raw: unknown,
  signal?: AbortSignal,
): Promise<{ result: string; unitBearing: boolean }> {
  const args = calculationInput.parse(raw);
  if (Object.keys(args.variables).length > 40)
    throw new Error("At most 40 variables are supported.");
  return runCalculationWorker(args, signal);
}
export async function runCalculationWorker(
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<any> {
  signal?.throwIfAborted();
  const moduleRequire = createRequire(
    typeof __filename !== "undefined"
      ? __filename
      : join(process.cwd(), "package.json"),
  );
  const worker = new Worker(source, {
    eval: true,
    workerData: {
      ...args,
      module:
        typeof __dirname !== "undefined" &&
        existsSync(join(__dirname, "math-runtime.cjs"))
          ? join(__dirname, "math-runtime.cjs")
          : existsSync(join(process.cwd(), "dist/main/math-runtime.cjs"))
            ? join(process.cwd(), "dist/main/math-runtime.cjs")
            : moduleRequire.resolve("mathjs"),
    },
    resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 2 },
  });
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error, value?: any) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      void worker.terminate();
      error ? reject(error) : resolve(value);
    };
    const abort = () => finish(new Error("Calculation cancelled."));
    let timer = setTimeout(
      () =>
        finish(
          new Error("Calculation worker initialization exceeded 15 seconds."),
        ),
      15000,
    );
    worker.on("message", (v) => {
      if (settled) return;
      if (v.ready) {
        clearTimeout(timer);
        timer = setTimeout(
          () =>
            finish(
              new Error("Calculation exceeded its 5-second evaluation budget."),
            ),
          5000,
        );
        return;
      }
      v.ok ? finish(undefined, v) : finish(new Error(v.error));
    });
    worker.once("error", (e) =>
      finish(e instanceof Error ? e : new Error(String(e))),
    );
    worker.once("exit", (code) => {
      if (code !== 0) finish(new Error("Calculation worker stopped."));
    });
    signal?.addEventListener("abort", abort, { once: true });
  });
}

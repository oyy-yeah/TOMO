// 独立部署用的 actionFields 替身：Muse 空间里它在构建时从服务端 schema
// 生成输入限制属性；独立部署没有该宏，返回空属性，服务端 zod 校验照常兜底。
const empty: any = new Proxy(function () { /* noop */ }, {
  get: () => empty,
  apply: () => empty,
});

export function actionFields(): any {
  return empty;
}

var V=globalThis,J=V.ShadowRoot&&(V.ShadyCSS===void 0||V.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,De=Symbol(),Ue=new WeakMap,W=class{constructor(e,t,i){if(this._$cssResult$=!0,i!==De)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=e,this.t=t}get styleSheet(){let e=this.o,t=this.t;if(J&&e===void 0){let i=t!==void 0&&t.length===1;i&&(e=Ue.get(t)),e===void 0&&((this.o=e=new CSSStyleSheet).replaceSync(this.cssText),i&&Ue.set(t,e))}return e}toString(){return this.cssText}},He=s=>new W(typeof s=="string"?s:s+"",void 0,De);var je=(s,e)=>{if(J)s.adoptedStyleSheets=e.map(t=>t instanceof CSSStyleSheet?t:t.styleSheet);else for(let t of e){let i=document.createElement("style"),n=V.litNonce;n!==void 0&&i.setAttribute("nonce",n),i.textContent=t.cssText,s.appendChild(i)}},me=J?s=>s:s=>s instanceof CSSStyleSheet?(e=>{let t="";for(let i of e.cssRules)t+=i.cssText;return He(t)})(s):s;var{is:Rt,defineProperty:Pt,getOwnPropertyDescriptor:Ot,getOwnPropertyNames:qt,getOwnPropertySymbols:Nt,getPrototypeOf:Lt}=Object,G=globalThis,Be=G.trustedTypes,It=Be?Be.emptyScript:"",Ut=G.reactiveElementPolyfillSupport,U=(s,e)=>s,ge={toAttribute(s,e){switch(e){case Boolean:s=s?It:null;break;case Object:case Array:s=s==null?s:JSON.stringify(s)}return s},fromAttribute(s,e){let t=s;switch(e){case Boolean:t=s!==null;break;case Number:t=s===null?null:Number(s);break;case Object:case Array:try{t=JSON.parse(s)}catch{t=null}}return t}},ze=(s,e)=>!Rt(s,e),Fe={attribute:!0,type:String,converter:ge,reflect:!1,useDefault:!1,hasChanged:ze};Symbol.metadata??=Symbol("metadata"),G.litPropertyMetadata??=new WeakMap;var k=class extends HTMLElement{static addInitializer(e){this._$Ei(),(this.l??=[]).push(e)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(e,t=Fe){if(t.state&&(t.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(e)&&((t=Object.create(t)).wrapped=!0),this.elementProperties.set(e,t),!t.noAccessor){let i=Symbol(),n=this.getPropertyDescriptor(e,i,t);n!==void 0&&Pt(this.prototype,e,n)}}static getPropertyDescriptor(e,t,i){let{get:n,set:a}=Ot(this.prototype,e)??{get(){return this[t]},set(r){this[t]=r}};return{get:n,set(r){let d=n?.call(this);a?.call(this,r),this.requestUpdate(e,d,i)},configurable:!0,enumerable:!0}}static getPropertyOptions(e){return this.elementProperties.get(e)??Fe}static _$Ei(){if(this.hasOwnProperty(U("elementProperties")))return;let e=Lt(this);e.finalize(),e.l!==void 0&&(this.l=[...e.l]),this.elementProperties=new Map(e.elementProperties)}static finalize(){if(this.hasOwnProperty(U("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(U("properties"))){let t=this.properties,i=[...qt(t),...Nt(t)];for(let n of i)this.createProperty(n,t[n])}let e=this[Symbol.metadata];if(e!==null){let t=litPropertyMetadata.get(e);if(t!==void 0)for(let[i,n]of t)this.elementProperties.set(i,n)}this._$Eh=new Map;for(let[t,i]of this.elementProperties){let n=this._$Eu(t,i);n!==void 0&&this._$Eh.set(n,t)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(e){let t=[];if(Array.isArray(e)){let i=new Set(e.flat(1/0).reverse());for(let n of i)t.unshift(me(n))}else e!==void 0&&t.push(me(e));return t}static _$Eu(e,t){let i=t.attribute;return i===!1?void 0:typeof i=="string"?i:typeof e=="string"?e.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(e=>this.enableUpdating=e),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(e=>e(this))}addController(e){(this._$EO??=new Set).add(e),this.renderRoot!==void 0&&this.isConnected&&e.hostConnected?.()}removeController(e){this._$EO?.delete(e)}_$E_(){let e=new Map,t=this.constructor.elementProperties;for(let i of t.keys())this.hasOwnProperty(i)&&(e.set(i,this[i]),delete this[i]);e.size>0&&(this._$Ep=e)}createRenderRoot(){let e=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return je(e,this.constructor.elementStyles),e}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(e=>e.hostConnected?.())}enableUpdating(e){}disconnectedCallback(){this._$EO?.forEach(e=>e.hostDisconnected?.())}attributeChangedCallback(e,t,i){this._$AK(e,i)}_$ET(e,t){let i=this.constructor.elementProperties.get(e),n=this.constructor._$Eu(e,i);if(n!==void 0&&i.reflect===!0){let a=(i.converter?.toAttribute!==void 0?i.converter:ge).toAttribute(t,i.type);this._$Em=e,a==null?this.removeAttribute(n):this.setAttribute(n,a),this._$Em=null}}_$AK(e,t){let i=this.constructor,n=i._$Eh.get(e);if(n!==void 0&&this._$Em!==n){let a=i.getPropertyOptions(n),r=typeof a.converter=="function"?{fromAttribute:a.converter}:a.converter?.fromAttribute!==void 0?a.converter:ge;this._$Em=n;let d=r.fromAttribute(t,a.type);this[n]=d??this._$Ej?.get(n)??d,this._$Em=null}}requestUpdate(e,t,i,n=!1,a){if(e!==void 0){let r=this.constructor;if(n===!1&&(a=this[e]),i??=r.getPropertyOptions(e),!((i.hasChanged??ze)(a,t)||i.useDefault&&i.reflect&&a===this._$Ej?.get(e)&&!this.hasAttribute(r._$Eu(e,i))))return;this.C(e,t,i)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(e,t,{useDefault:i,reflect:n,wrapped:a},r){i&&!(this._$Ej??=new Map).has(e)&&(this._$Ej.set(e,r??t??this[e]),a!==!0||r!==void 0)||(this._$AL.has(e)||(this.hasUpdated||i||(t=void 0),this._$AL.set(e,t)),n===!0&&this._$Em!==e&&(this._$Eq??=new Set).add(e))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(t){Promise.reject(t)}let e=this.scheduleUpdate();return e!=null&&await e,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(let[n,a]of this._$Ep)this[n]=a;this._$Ep=void 0}let i=this.constructor.elementProperties;if(i.size>0)for(let[n,a]of i){let{wrapped:r}=a,d=this[n];r!==!0||this._$AL.has(n)||d===void 0||this.C(n,void 0,a,d)}}let e=!1,t=this._$AL;try{e=this.shouldUpdate(t),e?(this.willUpdate(t),this._$EO?.forEach(i=>i.hostUpdate?.()),this.update(t)):this._$EM()}catch(i){throw e=!1,this._$EM(),i}e&&this._$AE(t)}willUpdate(e){}_$AE(e){this._$EO?.forEach(t=>t.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(e)),this.updated(e)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(e){return!0}update(e){this._$Eq&&=this._$Eq.forEach(t=>this._$ET(t,this[t])),this._$EM()}updated(e){}firstUpdated(e){}};k.elementStyles=[],k.shadowRootOptions={mode:"open"},k[U("elementProperties")]=new Map,k[U("finalized")]=new Map,Ut?.({ReactiveElement:k}),(G.reactiveElementVersions??=[]).push("2.1.2");var ve=globalThis,Ve=s=>s,K=ve.trustedTypes,We=K?K.createPolicy("lit-html",{createHTML:s=>s}):void 0,$e="$lit$",A=`lit$${Math.random().toFixed(9).slice(2)}$`,be="?"+A,Dt=`<${be}>`,R=document,H=()=>R.createComment(""),j=s=>s===null||typeof s!="object"&&typeof s!="function",ye=Array.isArray,Xe=s=>ye(s)||typeof s?.[Symbol.iterator]=="function",fe=`[ 	
\f\r]`,D=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,Je=/-->/g,Ge=/>/g,M=RegExp(`>|${fe}(?:([^\\s"'>=/]+)(${fe}*=${fe}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),Ke=/'/g,Qe=/"/g,Ze=/^(?:script|style|textarea|title)$/i,we=s=>(e,...t)=>({_$litType$:s,strings:e,values:t}),o=we(1),_e=we(2),bs=we(3),y=Symbol.for("lit-noChange"),g=Symbol.for("lit-nothing"),Ye=new WeakMap,T=R.createTreeWalker(R,129);function et(s,e){if(!ye(s)||!s.hasOwnProperty("raw"))throw Error("invalid template strings array");return We!==void 0?We.createHTML(e):e}var tt=(s,e)=>{let t=s.length-1,i=[],n,a=e===2?"<svg>":e===3?"<math>":"",r=D;for(let d=0;d<t;d++){let l=s[d],c,m,h=-1,p=0;for(;p<l.length&&(r.lastIndex=p,m=r.exec(l),m!==null);)p=r.lastIndex,r===D?m[1]==="!--"?r=Je:m[1]!==void 0?r=Ge:m[2]!==void 0?(Ze.test(m[2])&&(n=RegExp("</"+m[2],"g")),r=M):m[3]!==void 0&&(r=M):r===M?m[0]===">"?(r=n??D,h=-1):m[1]===void 0?h=-2:(h=r.lastIndex-m[2].length,c=m[1],r=m[3]===void 0?M:m[3]==='"'?Qe:Ke):r===Qe||r===Ke?r=M:r===Je||r===Ge?r=D:(r=M,n=void 0);let u=r===M&&s[d+1].startsWith("/>")?" ":"";a+=r===D?l+Dt:h>=0?(i.push(c),l.slice(0,h)+$e+l.slice(h)+A+u):l+A+(h===-2?d:u)}return[et(s,a+(s[t]||"<?>")+(e===2?"</svg>":e===3?"</math>":"")),i]},B=class s{constructor({strings:e,_$litType$:t},i){let n;this.parts=[];let a=0,r=0,d=e.length-1,l=this.parts,[c,m]=tt(e,t);if(this.el=s.createElement(c,i),T.currentNode=this.el.content,t===2||t===3){let h=this.el.content.firstChild;h.replaceWith(...h.childNodes)}for(;(n=T.nextNode())!==null&&l.length<d;){if(n.nodeType===1){if(n.hasAttributes())for(let h of n.getAttributeNames())if(h.endsWith($e)){let p=m[r++],u=n.getAttribute(h).split(A),v=/([.?@])?(.*)/.exec(p);l.push({type:1,index:a,name:v[2],strings:u,ctor:v[1]==="."?Y:v[1]==="?"?X:v[1]==="@"?Z:O}),n.removeAttribute(h)}else h.startsWith(A)&&(l.push({type:6,index:a}),n.removeAttribute(h));if(Ze.test(n.tagName)){let h=n.textContent.split(A),p=h.length-1;if(p>0){n.textContent=K?K.emptyScript:"";for(let u=0;u<p;u++)n.append(h[u],H()),T.nextNode(),l.push({type:2,index:++a});n.append(h[p],H())}}}else if(n.nodeType===8)if(n.data===be)l.push({type:2,index:a});else{let h=-1;for(;(h=n.data.indexOf(A,h+1))!==-1;)l.push({type:7,index:a}),h+=A.length-1}a++}}static createElement(e,t){let i=R.createElement("template");return i.innerHTML=e,i}};function P(s,e,t=s,i){if(e===y)return e;let n=i!==void 0?t._$Co?.[i]:t._$Cl,a=j(e)?void 0:e._$litDirective$;return n?.constructor!==a&&(n?._$AO?.(!1),a===void 0?n=void 0:(n=new a(s),n._$AT(s,t,i)),i!==void 0?(t._$Co??=[])[i]=n:t._$Cl=n),n!==void 0&&(e=P(s,n._$AS(s,e.values),n,i)),e}var Q=class{constructor(e,t){this._$AV=[],this._$AN=void 0,this._$AD=e,this._$AM=t}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(e){let{el:{content:t},parts:i}=this._$AD,n=(e?.creationScope??R).importNode(t,!0);T.currentNode=n;let a=T.nextNode(),r=0,d=0,l=i[0];for(;l!==void 0;){if(r===l.index){let c;l.type===2?c=new N(a,a.nextSibling,this,e):l.type===1?c=new l.ctor(a,l.name,l.strings,this,e):l.type===6&&(c=new ee(a,this,e)),this._$AV.push(c),l=i[++d]}r!==l?.index&&(a=T.nextNode(),r++)}return T.currentNode=R,n}p(e){let t=0;for(let i of this._$AV)i!==void 0&&(i.strings!==void 0?(i._$AI(e,i,t),t+=i.strings.length-2):i._$AI(e[t])),t++}},N=class s{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(e,t,i,n){this.type=2,this._$AH=g,this._$AN=void 0,this._$AA=e,this._$AB=t,this._$AM=i,this.options=n,this._$Cv=n?.isConnected??!0}get parentNode(){let e=this._$AA.parentNode,t=this._$AM;return t!==void 0&&e?.nodeType===11&&(e=t.parentNode),e}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(e,t=this){e=P(this,e,t),j(e)?e===g||e==null||e===""?(this._$AH!==g&&this._$AR(),this._$AH=g):e!==this._$AH&&e!==y&&this._(e):e._$litType$!==void 0?this.$(e):e.nodeType!==void 0?this.T(e):Xe(e)?this.k(e):this._(e)}O(e){return this._$AA.parentNode.insertBefore(e,this._$AB)}T(e){this._$AH!==e&&(this._$AR(),this._$AH=this.O(e))}_(e){this._$AH!==g&&j(this._$AH)?this._$AA.nextSibling.data=e:this.T(R.createTextNode(e)),this._$AH=e}$(e){let{values:t,_$litType$:i}=e,n=typeof i=="number"?this._$AC(e):(i.el===void 0&&(i.el=B.createElement(et(i.h,i.h[0]),this.options)),i);if(this._$AH?._$AD===n)this._$AH.p(t);else{let a=new Q(n,this),r=a.u(this.options);a.p(t),this.T(r),this._$AH=a}}_$AC(e){let t=Ye.get(e.strings);return t===void 0&&Ye.set(e.strings,t=new B(e)),t}k(e){ye(this._$AH)||(this._$AH=[],this._$AR());let t=this._$AH,i,n=0;for(let a of e)n===t.length?t.push(i=new s(this.O(H()),this.O(H()),this,this.options)):i=t[n],i._$AI(a),n++;n<t.length&&(this._$AR(i&&i._$AB.nextSibling,n),t.length=n)}_$AR(e=this._$AA.nextSibling,t){for(this._$AP?.(!1,!0,t);e!==this._$AB;){let i=Ve(e).nextSibling;Ve(e).remove(),e=i}}setConnected(e){this._$AM===void 0&&(this._$Cv=e,this._$AP?.(e))}},O=class{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(e,t,i,n,a){this.type=1,this._$AH=g,this._$AN=void 0,this.element=e,this.name=t,this._$AM=n,this.options=a,i.length>2||i[0]!==""||i[1]!==""?(this._$AH=Array(i.length-1).fill(new String),this.strings=i):this._$AH=g}_$AI(e,t=this,i,n){let a=this.strings,r=!1;if(a===void 0)e=P(this,e,t,0),r=!j(e)||e!==this._$AH&&e!==y,r&&(this._$AH=e);else{let d=e,l,c;for(e=a[0],l=0;l<a.length-1;l++)c=P(this,d[i+l],t,l),c===y&&(c=this._$AH[l]),r||=!j(c)||c!==this._$AH[l],c===g?e=g:e!==g&&(e+=(c??"")+a[l+1]),this._$AH[l]=c}r&&!n&&this.j(e)}j(e){e===g?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,e??"")}},Y=class extends O{constructor(){super(...arguments),this.type=3}j(e){this.element[this.name]=e===g?void 0:e}},X=class extends O{constructor(){super(...arguments),this.type=4}j(e){this.element.toggleAttribute(this.name,!!e&&e!==g)}},Z=class extends O{constructor(e,t,i,n,a){super(e,t,i,n,a),this.type=5}_$AI(e,t=this){if((e=P(this,e,t,0)??g)===y)return;let i=this._$AH,n=e===g&&i!==g||e.capture!==i.capture||e.once!==i.once||e.passive!==i.passive,a=e!==g&&(i===g||n);n&&this.element.removeEventListener(this.name,this,i),a&&this.element.addEventListener(this.name,this,e),this._$AH=e}handleEvent(e){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,e):this._$AH.handleEvent(e)}},ee=class{constructor(e,t,i){this.element=e,this.type=6,this._$AN=void 0,this._$AM=t,this.options=i}get _$AU(){return this._$AM._$AU}_$AI(e){P(this,e)}},st={M:$e,P:A,A:be,C:1,L:tt,R:Q,D:Xe,V:P,I:N,H:O,N:X,U:Z,B:Y,F:ee},Ht=ve.litHtmlPolyfillSupport;Ht?.(B,N),(ve.litHtmlVersions??=[]).push("3.3.2");var it=(s,e,t)=>{let i=t?.renderBefore??e,n=i._$litPart$;if(n===void 0){let a=t?.renderBefore??null;i._$litPart$=n=new N(e.insertBefore(H(),a),a,void 0,t??{})}return n._$AI(s),n};var ke=globalThis,b=class extends k{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){let e=super.createRenderRoot();return this.renderOptions.renderBefore??=e.firstChild,e}update(e){let t=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(e),this._$Do=it(t,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return y}};b._$litElement$=!0,b.finalized=!0,ke.litElementHydrateSupport?.({LitElement:b});var jt=ke.litElementPolyfillSupport;jt?.({LitElement:b});(ke.litElementVersions??=[]).push("4.2.2");var w={ATTRIBUTE:1,CHILD:2,PROPERTY:3,BOOLEAN_ATTRIBUTE:4,EVENT:5,ELEMENT:6},q=s=>(...e)=>({_$litDirective$:s,values:e}),E=class{constructor(e){}get _$AU(){return this._$AM._$AU}_$AT(e,t,i){this._$Ct=e,this._$AM=t,this._$Ci=i}_$AS(e,t){return this.update(e,t)}update(e,t){return this.render(...t)}};var{I:Bt}=st,nt=s=>s;var te=s=>s.strings===void 0,at=()=>document.createComment(""),L=(s,e,t)=>{let i=s._$AA.parentNode,n=e===void 0?s._$AB:e._$AA;if(t===void 0){let a=i.insertBefore(at(),n),r=i.insertBefore(at(),n);t=new Bt(a,r,s,s.options)}else{let a=t._$AB.nextSibling,r=t._$AM,d=r!==s;if(d){let l;t._$AQ?.(s),t._$AM=s,t._$AP!==void 0&&(l=s._$AU)!==r._$AU&&t._$AP(l)}if(a!==n||d){let l=t._$AA;for(;l!==a;){let c=nt(l).nextSibling;nt(i).insertBefore(l,n),l=c}}}return t},S=(s,e,t=s)=>(s._$AI(e,t),s),Ft={},se=(s,e=Ft)=>s._$AH=e,rt=s=>s._$AH,ie=s=>{s._$AR(),s._$AA.remove()};var ot=(s,e,t)=>{let i=new Map;for(let n=e;n<=t;n++)i.set(s[n],n);return i},lt=q(class extends E{constructor(s){if(super(s),s.type!==w.CHILD)throw Error("repeat() can only be used in text expressions")}dt(s,e,t){let i;t===void 0?t=e:e!==void 0&&(i=e);let n=[],a=[],r=0;for(let d of s)n[r]=i?i(d,r):r,a[r]=t(d,r),r++;return{values:a,keys:n}}render(s,e,t){return this.dt(s,e,t).values}update(s,[e,t,i]){let n=rt(s),{values:a,keys:r}=this.dt(e,t,i);if(!Array.isArray(n))return this.ut=r,a;let d=this.ut??=[],l=[],c,m,h=0,p=n.length-1,u=0,v=a.length-1;for(;h<=p&&u<=v;)if(n[h]===null)h++;else if(n[p]===null)p--;else if(d[h]===r[u])l[u]=S(n[h],a[u]),h++,u++;else if(d[p]===r[v])l[v]=S(n[p],a[v]),p--,v--;else if(d[h]===r[v])l[v]=S(n[h],a[v]),L(s,l[v+1],n[h]),h++,v--;else if(d[p]===r[u])l[u]=S(n[p],a[u]),L(s,n[h],n[p]),p--,u++;else if(c===void 0&&(c=ot(r,u,v),m=ot(d,h,p)),c.has(d[h]))if(c.has(d[p])){let $=m.get(r[u]),I=$!==void 0?n[$]:null;if(I===null){let Ie=L(s,n[h]);S(Ie,a[u]),l[u]=Ie}else l[u]=S(I,a[u]),L(s,n[h],I),n[$]=null;u++}else ie(n[p]),p--;else ie(n[h]),h++;for(;u<=v;){let $=L(s,l[v+1]);S($,a[u]),l[u++]=$}for(;h<=p;){let $=n[h++];$!==null&&ie($)}return this.ut=r,se(s,l),y}});var ae=5,f={bytes:s=>s>0?`${(s/1e9).toFixed(1)} GB`:"\u2014",ctx:s=>s?s>=1e3?`${(s/1e3).toFixed(0)}k`:String(s):"\u2014",duration:s=>s==null||s<0?"\u2014":s<1e3?`${s.toFixed(0)}ms`:s<1e4?`${(s/1e3).toFixed(1)}s`:s<6e4?`${Math.floor(s/1e3)}s`:`${Math.floor(s/6e4)}m ${(s%6e4/1e3).toFixed(0)}s`,countdown:s=>{if(!s||s<=0)return"\u2014";let e=s-Date.now();if(e<=0)return"now";let t=Math.ceil(e/6e4),i=Math.floor(t/60),n=Math.floor(i/24),a=i%24,r=t%60;return n>0?a>0?`${n}d ${a}h`:`${n}d`:i>0?r>0?`${i}h ${r}m`:`${i}h`:t<1?"< 1m":`${t}m`},tps:s=>s>0?s.toFixed(1):"\u2014",params:s=>s>0?`${s.toFixed(1)}B`:"\u2014",ago:s=>{if(!s)return"\u2014";let e=Date.now()-s;return e<5e3?"just now":e<6e4?`${Math.floor(e/1e3)}s ago`:e<36e5?`${Math.floor(e/6e4)}m ago`:`${Math.floor(e/36e5)}h ago`},status:s=>s==="success"?"Success":s==="waiting"?"Waiting":s==="running"?"Running":s==="aborted"?"Aborted":s==="capacity"?"Capacity":s==="rejected"?"Rejected":"Failed"};function ut(s){return s==="client_disconnect"?"Client disconnected":s==="upstream_abort"?"Upstream aborted":s||"Unknown"}function pt(s){return s==="capacity"?"Capacity":s==="network"?"Network":s==="timeout"?"Timeout":s==="upstream_error"?"Upstream error":s==="client_abort"?"Client abort":s||"Unknown"}function mt(s){return s==="retry_now"?"Retry now":s==="retry_later"?"Retry in a few seconds":s==="switch_model"?"Try another model":s==="no_retry"?"No retry needed":s||"No hint"}function re(s){return!s||s<=0?"muted":s<500?"good":s<2e3?"warn":"bad"}function oe(s){return s==="embeddings"?"Embeddings":s==="completions"?"Completions":s==="systemone"?"SystemOne":s==="audio"?"Audio":"Chat"}function gt(s){return s==="waiting"?"waiting":s==="running"?"running":s==="success"?"success":s==="rejected"?"rejected":s==="capacity"?"capacity":s==="aborted"?"aborted":"failed"}function ft(s){if(s.selectedNode&&s.selectedNode.includes("ollama.com")||s.selectedModel&&s.selectedModel.includes("ollama.com")||s.selectedModel&&s.selectedModel.includes("(cloud)"))return!0;let e=s.attempts?.find(t=>t.status==="success"||t.status==="running"||t.status==="waiting");return e?e.nodeHost?.includes("ollama.com")??!1:!1}function le(s){return s.selectedModel||s.candidates?.[0]?.modelName||"\u2014"}function vt(s){return s.status!=="failed"&&s.status!=="rejected"?null:s.error?s.error:s.attempts?.[s.attempts.length-1]?.error||null}function Ae(s){return s.promptChars>0?`[redacted] \xB7 ${s.promptChars} chars`:"No preview"}function $t(s){let e=[];return s.inputSummary&&e.push(s.inputSummary),s.candidateCount>0&&e.push(`${s.candidateCount} candidate${s.candidateCount===1?"":"s"}`),s.attemptCount>1?e.push(`${s.attemptCount} attempts`):s.attemptCount===1&&s.status!=="running"&&s.status!=="waiting"&&e.push("1 attempt"),s.stream&&e.push("stream"),e}function bt(s={}){let e=[];return s.supportsVision&&e.push(o`<span class="cap vision">Vision</span>`),s.supportsTools&&e.push(o`<span class="cap tools">Tools</span>`),s.supportsThinking&&e.push(o`<span class="cap thinking">Thinking</span>`),s.supportsAudio&&e.push(o`<span class="cap audio">Audio</span>`),s.supportsDecision&&e.push(o`<span class="cap decision" title="SystemOne decision model">Decision</span>`),s.isEmbedding&&e.push(o`<span class="cap embedding">Embed</span>`),e.length?o`<div class="caps">${e}</div>`:o`<span class="muted cap-fallback">text</span>`}function yt(s=[]){let e=s.flatMap(l=>Object.values(l.models||{})),t=s.filter(l=>l.reachable).length,i=s.reduce((l,c)=>l+(c.activeRequests||0),0),n=e.map(l=>l.recentTtft>0?l.recentTtft:l.recentLatency).filter(l=>l>0),a=e.map(l=>l.recentTps).filter(l=>l>0),r=n.length?n.reduce((l,c)=>l+c,0)/n.length:0,d=a.length?a.reduce((l,c)=>l+c,0)/a.length:0;return{online:t,totalNodes:s.length,totalModels:e.length,totalReqs:i,avgLat:r,avgTps:d}}function wt(s={}){let e=[];return s.preferReasoning&&e.push(o`<span class="badge b-yellow">reasoning</span>`),s.preferFast&&e.push(o`<span class="badge b-blue">fast</span>`),s.hasCodeSignals&&e.push(o`<span class="badge">code</span>`),s.needsTools&&e.push(o`<span class="badge b-blue">tools</span>`),s.needsVision&&e.push(o`<span class="badge">vision</span>`),s.needsAudio&&e.push(o`<span class="badge">audio</span>`),s.needsEmbeddings&&e.push(o`<span class="badge b-green">embedding</span>`),e.length?e:o`<span class="muted">—</span>`}var x=s=>s>0?`+${s.toFixed(1)}`:s<0?`\u2212${Math.abs(s).toFixed(1)}`:"0.0",ne=s=>s>.05?"rd-pos":s<-.05?"rd-neg":"rd-zero",zt={measured:"measured",blended:"measured + estimate",estimated:"estimate",live:"live",static:"model info"};function de(s){return Array.isArray(s?.rationale?.factors)}var Vt=new Set(["quality","latency","throughput","context","warm"]);function _t(s,e){return Vt.has(s.id)?s.weight>0:e.some(t=>t!==0)}function ce(s,e){return s?.rationale?.factors?.find(t=>t.id===e)}function Wt(s){let e=s.find(de);return e?e.rationale.factors.filter(t=>_t(t,s.map(i=>ce(i,t.id)?.points??0))):[]}function Jt(s){return s.length>18?`${s.slice(0,17)}\u2026`:s}function Gt(s){return String(s||"").replace(/^https?:\/\//,"").replace(/:11434$/,"")}function Kt(s){let e=s[0],t=e?.rationale;if(!t?.ranking)return"";let{ranking:i}=t;if(!i.against)return o`<span class="rd-verdict-main">Only one eligible candidate.</span>`;let n=ce(e,i.decisive);return o`
    <span class="rd-verdict-main">
      <strong>${e.modelName}</strong> leads
      <span class="rd-pos">${x(i.gap)}</span> over ${i.against}
    </span>
    ${n?o`<span class="rd-verdict-why">
          mainly <strong>${n.label}</strong>
          <span class="${ne(i.decisiveDelta)}">${x(i.decisiveDelta)}</span>
          — ${n.detail}
        </span>`:""}
  `}function Qt(s,e){let t=e.filter(n=>n.weight>0&&["quality","latency","throughput","context","warm","thinking"].includes(n.id)),i=t.reduce((n,a)=>n+a.weight,0)||1;return o`
    <div class="rd-weights" title="How much each factor can contribute under this profile">
      ${t.map(n=>o`
        <span class="rd-weight-seg rd-f-${n.id}" style="flex:${n.weight/i}"></span>`)}
    </div>
    <div class="rd-weight-legend">
      ${t.map(n=>o`
        <span class="rd-legend-item"><i class="rd-dot rd-f-${n.id}"></i>${n.label} ${n.weight}</span>`)}
    </div>
  `}function kt(s){let e=(s||[]).filter(de);if(!e.length)return"";let{profile:t,factors:i}=e[0].rationale;return o`
    <div class="rd-summary">
      <div class="rd-profile">
        <span class="badge b-blue">${t.kind}</span>
        <span class="rd-profile-reason">${t.reason}</span>
        ${t.tags.map(n=>o`<span class="badge">${n}</span>`)}
      </div>
      <div class="rd-verdict">${Kt(e)}</div>
      ${Qt(t,i)}
    </div>
  `}function At(s,e){let t=(s||[]).filter(de);if(t.length<2)return"";let i=Wt(t),n=a=>`${a.modelName}@${a.nodeHost}`;return o`
    <div class="rd-matrix-wrap">
      <table class="rd-matrix">
        <thead>
          <tr>
            <th></th>
            ${t.map(a=>o`
              <th class="${n(a)===e?"rd-col-winner":""}" title="${a.modelName} @ ${a.nodeHost}">
                <div class="rd-col-model">${Jt(a.modelName)}</div>
                <div class="rd-col-host">${Gt(a.nodeHost)}</div>
              </th>`)}
          </tr>
        </thead>
        <tbody>
          ${i.map(a=>o`
            <tr>
              <th class="rd-row-label" title="${a.detail}">${a.label}</th>
              ${t.map(r=>{let d=ce(r,a.id);return o`<td class="${ne(d?.points??0)} ${n(r)===e?"rd-col-winner":""}"
                  title="${d?.detail??""}">${d?x(d.points):"\u2014"}</td>`})}
            </tr>`)}
          <tr class="rd-total-row">
            <th class="rd-row-label">Total</th>
            ${t.map(a=>o`
              <td class="${n(a)===e?"rd-col-winner":""}">${a.rationale.total.toFixed(1)}</td>`)}
          </tr>
        </tbody>
      </table>
    </div>
  `}function Et(s,e){if(!de(s))return"";let t=s.rationale,i=e&&e.modelName===s.modelName&&e.nodeHost===s.nodeHost,n=t.factors.filter(r=>_t(r,[r.points])),a=t.ranking;return o`
    <div class="rd-detail">
      ${a&&a.against?o`<div class="rd-rank">
            ${i?o`Rank 1 of ${a.of} · <span class="rd-pos">${x(a.gap)}</span> vs ${a.against}`:o`Rank ${a.rank} of ${a.of} · <span class="rd-neg">${x(a.gap)}</span> vs ${a.against}${a.decisive?o`, mostly ${t.factors.find(r=>r.id===a.decisive)?.label??a.decisive} <span class="rd-neg">${x(a.decisiveDelta)}</span>`:""}`}
          </div>`:""}
      ${n.map(r=>{let d=ce(e,r.id),l=!i&&d?r.points-d.points:null,c=Math.min(100,Math.abs(r.value)*100);return o`
          <div class="rd-factor">
            <div class="rd-factor-head">
              <span class="rd-factor-label">${r.label}</span>
              <span class="rd-meter ${r.value<0?"rd-meter-neg":""}">
                <span class="rd-meter-fill rd-f-${r.id}" style="width:${c}%"></span>
              </span>
              <span class="rd-factor-pts ${ne(r.points)}">${x(r.points)}</span>
              <span class="rd-factor-delta ${l===null?"":ne(l)}"
                title="Difference to the winner's contribution">${l===null||Math.abs(l)<.05?"":x(l)}</span>
            </div>
            <div class="rd-factor-detail">
              <span class="rd-src rd-src-${r.source}">${zt[r.source]??r.source}</span>
              ${r.detail}
              <span class="rd-factor-calc">· ${(r.value*100).toFixed(0)}% × ${r.weight}</span>
            </div>
          </div>`})}
      <div class="rd-factor rd-factor-total">
        <div class="rd-factor-head">
          <span class="rd-factor-label">Total</span>
          <span class="rd-meter"></span>
          <span class="rd-factor-pts">${t.total.toFixed(1)}</span>
          <span class="rd-factor-delta"></span>
        </div>
      </div>
    </div>
  `}function St(s="Typing"){return o`
    <span class="typing-indicator" aria-label="${s}">
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
    </span>
  `}function Yt(s,e={}){if(!s)return e.showTyping?St(e.typingLabel||"Typing"):o`<span class="muted">(empty)</span>`;let t=[],i=/```(\w*)\n?([\s\S]*?)```/g,n=0,a;for(;(a=i.exec(s))!==null;){let d=s.slice(n,a.index);d&&t.push(dt(d));let l=a[1]||"",c=a[2];if((l==="json"||l==="")&&c.trim().startsWith("{"))try{c=JSON.stringify(JSON.parse(c),null,2),l="json"}catch{}t.push(o`<pre class="msg-code-block"><code class="msg-code-lang">${l?o`<span class="msg-code-label">${l}</span>`:""}</code><code class=${l?`language-${l}`:""}>${c}</code></pre>`),n=a.index+a[0].length}let r=s.slice(n);return r&&t.push(dt(r)),t}function dt(s){let e=[],t=/`([^`]+)`/g,i=0,n;for(;(n=t.exec(s))!==null;){let r=s.slice(i,n.index);r&&e.push(o`<span class="msg-text">${r}</span>`),e.push(o`<code class="msg-code-inline">${n[1]}</code>`),i=n.index+n[0].length}let a=s.slice(i);return a&&e.push(o`<span class="msg-text">${a}</span>`),e}function Xt(s,e=!1){return!s&&!e?"":o`
    <details class="msg-thinking ${e?"is-live":""}" ?open=${e}>
      <summary class="msg-thinking-summary">
        <span class="msg-thinking-icon">◆</span>
        Thinking
      </summary>
      <div class="msg-thinking-content">
        ${s||St("Thinking in progress")}
      </div>
    </details>
  `}function Zt(s){return!s||!s.length?"":o`
    <div class="msg-images">
      ${s.map(e=>o`
          <a
            class="msg-image-link"
            href="${e.url}"
            target="_blank"
            rel="noopener noreferrer"
            title="Open image"
          >
            <img
              class="msg-image-thumb"
              src="${e.url}"
              alt="Attached image"
              loading="lazy"
              decoding="async"
            />
          </a>
        `)}
    </div>
  `}function es(s){return s?.length?s.map(e=>{let t=e.function.arguments;try{t=JSON.stringify(JSON.parse(e.function.arguments),null,2)}catch{}return o`
      <div class="msg-tool-call">
        <div class="msg-tool-call-header">
          <span class="msg-tool-call-icon">ƒ</span>
          <span class="msg-tool-call-name">${e.function.name}</span>
          ${e.id?o`<span class="msg-tool-call-id">${e.id}</span>`:""}
        </div>
        <pre class="msg-tool-call-args">${t}</pre>
      </div>
    `}):""}function ts(s,e){let t=s.name||"";if(!t&&s.toolCallId&&e){for(let i of e)if(i.toolCalls){let n=i.toolCalls.find(a=>a.id===s.toolCallId);if(n){t=n.function.name;break}}}return o`
    <div class="msg-tool-result">
      <div class="msg-tool-result-header">
        <span class="msg-tool-result-icon">↩</span>
        ${t?o`<span class="msg-tool-result-name">${t}</span>`:o`<span class="msg-tool-result-name muted">tool result</span>`}
        ${s.toolCallId?o`<span class="msg-tool-call-id">${s.toolCallId}</span>`:""}
      </div>
      <pre class="msg-tool-result-content">${s.content||o`<span class="muted">(empty)</span>`}</pre>
    </div>
  `}function ct(s,e,t=!1){if(s.role==="tool")return ts(s,e);let i=Xt(s.thinking,t),n=es(s.toolCalls),a=Zt(s.images),r=Yt(s.content,{showTyping:t,typingLabel:"Assistant is typing"});return s.role==="system"&&s.content?.length>200?o`
      ${i}
      ${n}
      ${a}
      <details class="msg-system-details">
        <summary class="msg-system-summary">
          ${s.content.slice(0,120).trim()}…
        </summary>
        <div class="msg-body-inner">${r}</div>
      </details>
    `:o`${i}${n}${a}<div class="msg-body-inner">${r}</div>`}var ht={system:"System",user:"User",assistant:"Assistant",tool:"Tool",state:"State",question:"Question"};function _(s){return`${Math.round(s*100)}%`}function ss(s,e){let t=Math.min(1,Math.max(0,Number(e.noul)||0));return o`
    <div class="so-answer">
      <div class="so-answer-title">${s}</div>
      <div class="so-noul">
        <span class="so-noul-label so-noul-label--false">false ${_(1-t)}</span>
        <div class="so-noul-bar" title="${_(t)} true">
          <div class="so-noul-fill so-noul-fill--false" style="width: ${_(1-t)}"></div>
          <div class="so-noul-fill so-noul-fill--true" style="width: ${_(t)}"></div>
        </div>
        <span class="so-noul-label so-noul-label--true">${_(t)} true</span>
      </div>
    </div>
  `}function is(s,e){let t=e.probabilities||{},i=e.choice,n=Object.entries(t).sort((a,r)=>r[1]-a[1]);return o`
    <div class="so-answer">
      <div class="so-answer-title">${s} → <strong>${i}</strong>
        <span class="so-confidence" title="Distribution concentration (1 − H(p)/ln(N)); not calibrated correctness">conf ${_(Number(e.confidence)||0)}</span>
      </div>
      <div class="so-choice">
        ${n.map(([a,r])=>o`
            <div class="so-choice-row${a===i?" so-choice-row--winner":""}">
              <span class="so-choice-opt">${a}</span>
              <div class="so-choice-track">
                <div class="so-choice-fill" style="width: ${_(Number(r)||0)}"></div>
              </div>
              <span class="so-choice-pct">${_(Number(r)||0)}</span>
            </div>
          `)}
      </div>
    </div>
  `}function ns(s,e){let t=e.legend||{},i=e.probabilities||{},n=Object.keys(t),a=n.length,r=Number(e.score)||0,d=a>1?Math.min(1,Math.max(0,r/(a-1))):0;return o`
    <div class="so-answer">
      <div class="so-answer-title">${s} → <strong>score ${r.toFixed(2)}</strong>
        <span class="so-confidence" title="Distribution concentration (1 − H(p)/ln(N)); not calibrated correctness">conf ${_(Number(e.confidence)||0)}</span>
      </div>
      <div class="so-score">
        <div class="so-score-track">
          <div class="so-score-marker" style="left: ${_(d)}"></div>
        </div>
        <div class="so-score-legend">
          ${n.map(l=>o`
              <span class="so-score-criterion">
                <span class="so-score-idx">${l}</span> ${t[l]}
                <span class="so-choice-pct">${_(Number(i[l])||0)}</span>
              </span>
            `)}
        </div>
      </div>
    </div>
  `}function as(s){let e=Object.entries(s||{});return e.length?o`
    <div class="so-answers">
      ${e.map(([t,i])=>!i||typeof i!="object"?null:i.type==="noul"?ss(t,i):i.type==="choice"?is(t,i):i.type==="score"?ns(t,i):null)}
    </div>
  `:null}function rs(s){let e=/```json\n?([\s\S]*?)```/.exec(s.content||"");if(!e)return null;let t;try{t=JSON.parse(e[1])}catch{return null}let i=as(t);return i?o`
    <div class="msg-body-inner msg-body-inner--dom">
      ${i}
      <details class="msg-system-details so-raw-details">
        <summary class="msg-system-summary">Raw JSON</summary>
        <pre class="msg-code-block"><code class="language-json">${JSON.stringify(t,null,2)}</code></pre>
      </details>
    </div>
  `:null}function xt(s){if(!s)return o`<div class="empty">No request selected.</div>`;if(!s.messageList?.length)return s.endpointType==="audio"&&s.audio?.path?o`
        <div class="message-thread">
          <div class="audio-preview">
            <audio controls preload="metadata" src=${`/admin/audio/${s.requestId}`}></audio>
          </div>
        </div>
      `:o`<div class="preview-box">
      ${Ae(s)||"No preview available."}
    </div>`;let e=s.endpointType==="systemone",t=s.messageList,i=s.status==="waiting"||s.status==="running";return o`
    <div class="message-thread">
      ${s.endpointType==="audio"&&s.audio?.path?o`
            <div class="msg msg--user">
              <div class="msg-header">
                <span class="msg-avatar msg-avatar--user">U</span>
                <span class="msg-role">${ht.user??"User"}</span>
                <span class="msg-index">#0</span>
              </div>
              <div class="msg-body">
                <div class="audio-preview">
                  <audio controls preload="metadata" src=${`/admin/audio/${s.requestId}`}></audio>
                </div>
              </div>
            </div>
          `:""}
      ${t.map((n,a)=>{let r=a===t.length-1,d=i&&r&&n.role==="assistant";return o`
          <div class="msg msg--${n.role}">
            <div class="msg-header">
              <span class="msg-avatar msg-avatar--${n.role}">
                ${n.role==="tool"?o`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`:n.role.charAt(0).toUpperCase()}
              </span>
              <span class="msg-role">
                ${ht[n.role]??n.role}
              </span>
              ${n.name?o`<span class="msg-fn-name">${n.name}</span>`:""}
              <span class="msg-index">#${a+1}</span>
            </div>
            <div class="msg-body">
              ${e&&n.role==="assistant"?rs(n)??ct(n,t,d):ct(n,t,d)}
            </div>
          </div>
        `})}
    </div>
  `}var Ee=class extends b{static properties={summary:{attribute:!1}};constructor(){super(),this.summary={online:0,totalNodes:0,totalModels:0,totalReqs:0,avgLat:0,avgTps:0}}createRenderRoot(){return this}render(){return o`
      <div class="summary">
        <div class="stat">
          <div class="stat-label">Nodes Online</div>
          <div class="stat-val green">${this.summary.online||"\u2014"}</div>
          <div class="stat-sub">of ${this.summary.totalNodes} configured</div>
        </div>
        <div class="stat">
          <div class="stat-label">Total Models</div>
          <div class="stat-val blue">${this.summary.totalModels||"\u2014"}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Active Requests</div>
          <div
            class="stat-val ${this.summary.totalReqs>0?"yellow":"blue"}"
          >
            ${this.summary.totalReqs||0}
          </div>
        </div>
        <div class="stat">
          <div class="stat-label">Average Latency</div>
          <div
            class="stat-val ${this.summary.avgLat>0?re(this.summary.avgLat):"muted"}"
          >
            ${f.duration(this.summary.avgLat)}
          </div>
        </div>
        <div class="stat">
          <div class="stat-label">
            Average <abbr title="Tokens Per Second">TPS</abbr>
          </div>
          <div
            class="stat-val ${this.summary.avgTps>0?"blue":"muted stat-val-empty"}"
          >
            ${f.tps(this.summary.avgTps)}
          </div>
        </div>
      </div>
    `}};globalThis.customElements.define("dashboard-summary",Ee);var Se=class extends b{static properties={node:{attribute:!1},forcedModel:{attribute:!1},cloudUsage:{attribute:!1},_removing:{state:!0},_removeError:{state:!0},_waking:{state:!0},_wakeError:{state:!0},_wakeSuccess:{state:!0},_cloudAvailable:{state:!0},_cloudLoading:{state:!0},_cloudError:{state:!0},_cloudMutating:{state:!0},_collapsed:{state:!0},_forcingModel:{state:!0},_forceError:{state:!0},_togglingModel:{state:!0}};constructor(){super(),this.node=null,this.forcedModel=null,this.cloudUsage=null,this._removing=!1,this._removeError="",this._waking=!1,this._wakeError="",this._wakeSuccess=!1,this._cloudAvailable=[],this._cloudLoading=!1,this._cloudError="",this._cloudMutating=!1,this._collapsed=!1,this._forcingModel="",this._forceError="",this._togglingModel="",this._lastKnownModels={},this._collapseInitialized=!1}_toggleCollapsed(){this._collapsed=!this._collapsed}createRenderRoot(){return this}updated(e){e.has("node")&&this.node&&!this._collapseInitialized&&(this._collapseInitialized=!0,this._collapsed=!this.node.reachable)}connectedCallback(){super.connectedCallback(),this.node?.cloud&&this._fetchCloudAvailable()}async _onRemove(){if(!(this._removing||!this.node)){this._removing=!0,this._removeError="";try{let e=await fetch(`/admin/inventory/nodes/${encodeURIComponent(this.node.host)}`,{method:"DELETE"});if(!e.ok){let t=await e.json().catch(()=>({}));throw new Error(t.error??e.statusText)}this.dispatchEvent(new CustomEvent("node-removed",{bubbles:!0,composed:!0,detail:{host:this.node.host}}))}catch(e){this._removeError=e.message,setTimeout(()=>{this._removeError=""},4e3)}finally{this._removing=!1}}}async _onWake(){if(!(this._waking||!this.node)){this._waking=!0,this._wakeError="",this._wakeSuccess=!1;try{let e=await fetch(`/admin/inventory/nodes/${encodeURIComponent(this.node.host)}/wake`,{method:"POST"});if(!e.ok){let t=await e.json().catch(()=>({}));throw new Error(t.error??e.statusText)}this._wakeSuccess=!0,setTimeout(()=>{this._wakeSuccess=!1},5e3),this.dispatchEvent(new CustomEvent("node-wake-triggered",{bubbles:!0,composed:!0,detail:{host:this.node.host}}))}catch(e){this._wakeError=e.message,setTimeout(()=>{this._wakeError=""},5e3)}finally{this._waking=!1}}}async _fetchCloudAvailable(){this._cloudLoading=!0,this._cloudError="";try{let e=await fetch("/admin/cloud/models");if(!e.ok)throw new Error((await e.json().catch(()=>({}))).error??e.statusText);let t=await e.json();this._cloudAvailable=t.available??[]}catch(e){this._cloudError=e.message}finally{this._cloudLoading=!1}}async _addModel(e){if(!(!e||this._cloudMutating)){this._cloudMutating=!0;try{let t=await fetch("/admin/cloud/models",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:e})});if(!t.ok)throw new Error((await t.json().catch(()=>({}))).error??t.statusText);await this._fetchCloudAvailable()}catch(t){this._cloudError=t.message,setTimeout(()=>{this._cloudError=""},4e3)}finally{this._cloudMutating=!1}}}async _removeModel(e){if(!this._cloudMutating){this._cloudMutating=!0;try{let t=await fetch(`/admin/cloud/models/${encodeURIComponent(e)}`,{method:"DELETE"});if(!t.ok)throw new Error((await t.json().catch(()=>({}))).error??t.statusText);await this._fetchCloudAvailable()}catch(t){this._cloudError=t.message,setTimeout(()=>{this._cloudError=""},4e3)}finally{this._cloudMutating=!1}}}_onDropdownChange(e){let t=e.target.value;t&&(e.target.value="",this._addModel(t))}async _toggleDisabled(e,t){if(!(this._togglingModel||!this.node)){this._togglingModel=e;try{let i=await fetch(`/admin/inventory/nodes/${encodeURIComponent(this.node.host)}/models/${encodeURIComponent(e)}`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({disabled:!t})});if(!i.ok){let n=await i.json().catch(()=>({}));throw new Error(n.error??i.statusText)}this.dispatchEvent(new CustomEvent("model-disabled-changed",{bubbles:!0,composed:!0,detail:{host:this.node.host,name:e,disabled:!t}}))}catch(i){this._forceError=i.message,setTimeout(()=>{this._forceError=""},4e3)}finally{this._togglingModel=""}}}async _forceModel(e){if(!this._forcingModel){this._forcingModel=e,this._forceError="";try{let t=await fetch("/admin/force-model",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:e})}),i=await t.json().catch(()=>({}));if(!t.ok)throw new Error(i.error??t.statusText);this.dispatchEvent(new CustomEvent("force-model-set",{bubbles:!0,composed:!0,detail:{model:i.model,expiresAt:i.expiresAt}}))}catch(t){this._forceError=t.message,setTimeout(()=>{this._forceError=""},4e3)}finally{this._forcingModel=""}}}async _cancelForceModel(){if(!this._forcingModel){this._forcingModel="__cancel__";try{let e=await fetch("/admin/force-model",{method:"DELETE"});if(!e.ok)throw new Error(e.statusText);this.dispatchEvent(new CustomEvent("force-model-cleared",{bubbles:!0,composed:!0}))}catch(e){this._forceError=e.message,setTimeout(()=>{this._forceError=""},4e3)}finally{this._forcingModel=""}}}_renderCloudFooter(e){let t=this.cloudUsage,i=r=>r>=90?"danger":r>=70?"warn":"",n=this._cloudAvailable.filter(r=>!e.has(r.name)).sort((r,d)=>r.name.localeCompare(d.name)),a=this._cloudLoading?"Loading models\u2026":n.length===0?"No more models available":"+ Add cloud model\u2026";return o`
      <div class="cloud-usage-footer">
        <div class="cloud-add-wrap">
          ${this._cloudError?o`<span class="cloud-add-error">${this._cloudError}</span>`:""}
          <select
            class="cloud-add-select"
            ?disabled=${this._cloudMutating||this._cloudLoading}
            @change=${this._onDropdownChange}
          >
            <option value="">${a}</option>
            ${n.map(r=>o`<option value=${r.name}>${r.name}</option>`)}
          </select>
        </div>
        ${t?o`
              <div class="cloud-usage-bars">
                <div class="usage-bar-row">
                  <span class="usage-label">Session</span>
                  <div class="usage-track">
                    <div
                      class="usage-fill ${i(t.sessionPct)}"
                      style="width:${t.sessionPct}%"
                    ></div>
                  </div>
                  <span class="usage-pct ${i(t.sessionPct)}"
                    >${t.sessionPct}%</span
                  >
                  <span class="usage-reset muted"
                    >↺ ${f.countdown(t.sessionResetMs)}</span
                  >
                </div>
                <div class="usage-bar-row">
                  <span class="usage-label">Weekly</span>
                  <div class="usage-track">
                    <div
                      class="usage-fill ${i(t.weeklyPct)}"
                      style="width:${t.weeklyPct}%"
                    ></div>
                  </div>
                  <span class="usage-pct ${i(t.weeklyPct)}"
                    >${t.weeklyPct}%</span
                  >
                  <span class="usage-reset muted"
                    >↺ ${f.countdown(t.weeklyResetMs)}</span
                  >
                </div>
              </div>
            `:""}
      </div>
    `}_renderModelTable(e,{isCloud:t,isEmbedding:i,isDecision:n,activeNames:a}){if(e.length===0)return"";let r=i?"Dim":n?"OPTS":"TPS",d=[t?"cloud-table":"",i?"embed-table":""].filter(Boolean).join(" ");return o`
      <div class="models-wrap">
        <table class="${d}">
          <colgroup>
            <col class="c-model" />
            ${t?"":o`<col class="c-size" />`}
            <col class="c-params" />
            <col class="c-ctx" />
            <col class="c-latency" />
            <col class="c-tps" />
            <col class="c-reqs" />
            <col class="c-lastused" />
            <col class="c-action" />
          </colgroup>
          <thead>
            <tr>
              <th>Model</th>
              ${t?"":o`<th>Size</th>`}
              <th>Params</th>
              <th>Ctx</th>
              <th title="Time to first token (EMA over recent requests)">TTFT</th>
              <th
                title=${n?"Max SystemOne choice criteria per question, learned from upstream caps":"Decoding speed (tokens/s), excluding model load"}
                >${r}</th
              >
              <th>Req/Fails</th>
              <th>Last used</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${e.map(l=>this._renderModelRow(l,{isCloud:t,isEmbedding:i,isDecision:n}))}
          </tbody>
        </table>
      </div>
    `}_renderModelRow(e,{isCloud:t,isEmbedding:i,isDecision:n}){return o`
      <tr
        class="${e.activeRequests>0?"model-active":""} ${e.disabled?"model-disabled":""} ${this.forcedModel===e.name?"model-forced":""}"
      >
        <td class="td-model">
          <div class="model-name">
            ${this.forcedModel===e.name?o`<span
                  class="model-forced-pin"
                  title="Pinned for next request"
                  >▶</span
                >`:""}
            ${e.activeRequests>0?o`<span
                  class="model-active-dot"
                  title="${e.activeRequests} request(s) running"
                ></span>`:""}
            ${e.name}
          </div>
          <div class="model-fam">${e.family||"\u2014"}</div>
          <div class="model-caps">${bt(e.profile)}</div>
        </td>
        ${t?"":o`<td class="mono">${f.bytes(e.size)}</td>`}
        <td class="mono">${f.params(e.profile?.parameters)}</td>
        <td class="mono">${f.ctx(e.profile?.contextLength)}</td>
        <td>
          ${(()=>{let a=e.recentTtft>0,r=a?e.recentTtft:e.recentLatency,d=a?`First token after ${f.duration(r)} \xB7 model load ~${f.duration(e.recentLoadMs)}`:"Recent response latency (legacy metric, TTFT pending)";return o`<span class="mono ${re(r)}"
              title=${d}>${f.duration(r)}</span
            >`})()}
        </td>
        <td class="mono">
          ${(()=>{if(i)return e.profile?.embeddingDim||"\u2014";if(n){let a=e.systemoneMaxCriteria||0;return o`<span class="mono ${a?"":"muted"}"
                >${a?`\u2264${a}`:"\u2014"}</span
              >`}return o`<span
                class="mono ${f.tps(e.recentTps)==="\u2014"?"muted":""}"
                title="Decoding speed (tokens/s), excluding model load"
                >${f.tps(e.recentTps)}</span
              >`})()}
        </td>
        <td class="mono">
          ${e.totalRequests||0}<span class="muted">/</span
          ><span class="${e.failures>0?"bad":"muted"}"
            >${e.failures||0}</span
          >
        </td>
        <td
          class="mono muted"
          title="${e.lastRoutedAt?new Date(e.lastRoutedAt).toLocaleString():"Never used"}"
        >
          ${f.ago(e.lastRoutedAt)}
        </td>
        <td class="td-action">
          <div class="td-action-inner">
            ${i?"":o`
                  <button
                    class="btn-force-model ${this.forcedModel===e.name?"is-active":""}"
                    title="${this.forcedModel===e.name?"Cancel force override for "+e.name:"Force "+e.name+" for the next request"}"
                    ?disabled=${!this.node.reachable||e.disabled||this._forcingModel!==""}
                    @click=${()=>this.forcedModel===e.name?this._cancelForceModel():this._forceModel(e.name)}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <line x1="12" y1="6" x2="21" y2="6" />
                      <line x1="12" y1="12" x2="21" y2="12" />
                      <line x1="12" y1="18" x2="21" y2="18" />
                      <path d="M4 14 V 9 a 3 3 0 0 1 3 -3 h 5" />
                      <polyline points="9 3 12 6 9 9" />
                    </svg>
                  </button>
                `}
            <button
              class="btn-toggle-disabled"
              title="${e.disabled?"Enable "+e.name+" on this node":"Disable "+e.name+" on this node (router will skip it)"}"
              ?disabled=${this._togglingModel===e.name}
              @click=${()=>this._toggleDisabled(e.name,!!e.disabled)}
              style="${t?"display:none":""}"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="currentColor"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                ${e.disabled?_e`<polygon points="7 4 20 12 7 20 7 4" />`:_e`<rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" />`}
              </svg>
            </button>
            ${t?o`
                  <button
                    class="btn-cloud-remove"
                    title="Remove ${e.name} from cloud node"
                    ?disabled=${this._cloudMutating}
                    @click=${()=>this._removeModel(e.name)}
                  >
                    ✕
                  </button>
                `:""}
          </div>
        </td>
      </tr>
    `}render(){if(!this.node)return o``;let e=this.node.models||{};this.node.reachable&&Object.keys(e).length>0&&(this._lastKnownModels=e);let t=Object.keys(e).length>0?e:this._lastKnownModels,i=Object.values(t),n=i.filter($=>!$.profile?.isEmbedding&&!$.profile?.supportsDecision),a=i.filter($=>$.profile?.supportsDecision&&!$.profile?.isEmbedding),r=i.filter($=>$.profile?.isEmbedding),d=this.node.host.replace(/^https?:\/\//,""),l=!!this.node.cloud,c=new Set(i.map($=>$.name)),m=this.node.reachable?"ok":"err",h=this.cloudUsage?.plan??null,p=!this.node.reachable&&!!this.node.mac&&!l,u=h?`\u2601\uFE0F  Cloud \u30FB${h}`:"\u2601\uFE0F  Cloud",v=h==="Max"?"b-purple":h==="Pro"?"b-green":"b-blue";return o`
      <div class="node-card ${m}">
        <div class="node-header">
          <button
            class="node-summary"
            type="button"
            aria-expanded=${!this._collapsed}
            @click=${this._toggleCollapsed}
          >
            <div class="node-title">
              <div class="node-dot ${this.node.reachable?"ok":"err"}"></div>
              <span class="node-host">${d}</span>
            </div>
            <div class="node-badges">
              ${l?o`<span class="badge ${v}"
                    >${u}</span
                  >`:""}
              <span class="badge ${this.node.reachable?"b-green":"b-red"}">
                ${this.node.reachable?"Online":"Offline"}
              </span>
              ${this.node.activeRequests>0?o`<span class="badge b-blue"
                    >${this.node.activeRequests} active</span
                  >`:""}
              ${Number.isFinite(this.node.maxConcurrentRequests)?o`<span
                    class="badge ${this.node.atCapacity?"b-red":""}"
                  >
                    ${this.node.activeRequests||0}/${this.node.maxConcurrentRequests}
                  </span>`:""}
              <span class="badge">
                ${i.length} model${i.length===1?"":"s"}
              </span>
            </div>
          </button>

          <div class="node-actions">
            ${p?o`
                  <button
                    class="node-action-btn node-action-wake ${this._waking?"waking":""} ${this._wakeSuccess?"wake-ok":""}"
                    title="Send Wake-on-LAN magic packet to ${this.node.mac}"
                    aria-label="Wake node"
                    ?disabled=${this._waking}
                    @click=${this._onWake}
                  >
                    ${this._waking?o`<span class="node-action-spinner"></span>`:o`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`}
                  </button>
                  ${this._wakeError?o`<span class="wake-error">${this._wakeError}</span>`:""}
                  ${this._wakeSuccess?o`<span class="wake-success">Packet sent!</span>`:""}
                `:""}
            ${l?"":o`
                  <button
                    class="node-action-btn node-action-remove"
                    title="Remove node from inventory"
                    aria-label="Remove node"
                    ?disabled=${this._removing}
                    @click=${this._onRemove}
                  >
                    ${this._removing?o`<span class="node-action-spinner"></span>`:o`<svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="3 6 5 6 21 6" />
                          <path
                            d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"
                          />
                          <path d="M10 11v6M14 11v6" />
                          <path d="M9 6V4h6v2" />
                        </svg>`}
                  </button>
                  ${this._removeError?o`<span class="remove-error"
                        >${this._removeError}</span
                      >`:""}
                `}
            <button
              class="node-action-btn node-action-collapse"
              type="button"
              aria-label=${this._collapsed?"Expand node":"Collapse node"}
              @click=${this._toggleCollapsed}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
                style="transition: transform 0.2s; transform: rotate(${this._collapsed?"-90deg":"0deg"})"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </div>
        </div>

        ${this._collapsed?"":o`
              ${this._forceError?o`<div class="force-error-banner">
                    ${this._forceError}
                  </div>`:""}
              ${i.length===0&&!l?o`
                    <div class="node-empty-state">
                      <span class="node-empty-icon">📢</span>
                      <span class="node-empty-text">No models discovered</span>
                      <span class="node-empty-sub">
                        ${this.node.reachable?"Node online but no models loaded.":"Node offline."}
                      </span>
                    </div>
                  `:o`
                    ${n.length>0?this._renderModelTable(n,{isCloud:l,isEmbedding:!1,isDecision:!1,activeNames:c}):""}
                    ${a.length>0?o`
                          <div class="models-section-header">
                            Decision models
                          </div>
                          ${this._renderModelTable(a,{isCloud:l,isEmbedding:!1,isDecision:!0,activeNames:c})}
                        `:""}
                    ${r.length>0?o`
                          <div class="models-section-header">
                            Embedding models
                          </div>
                          ${this._renderModelTable(r,{isCloud:l,isEmbedding:!0,activeNames:c})}
                        `:""}
                  `}
              ${l?this._renderCloudFooter(c):""}
            `}
      </div>
    `}};globalThis.customElements.define("node-card",Se);var os=new Set(["auto","auto-fast","auto-think","auto-local"]),xe=class extends b{static properties={open:{type:Boolean},request:{attribute:!1},expandedCandidates:{state:!0}};constructor(){super(),this.open=!1,this.request=null,this.expandedCandidates=new Set}updated(){this.open&&this.request&&this.dispatchEvent(new Event("syntax-highlight",{bubbles:!0,composed:!0}))}createRenderRoot(){return this}emitClose(){this.dispatchEvent(new CustomEvent("drawer-close",{bubbles:!0,composed:!0}))}async handleTerminate(){if(this.request)try{await fetch(`/admin/requests/${encodeURIComponent(this.request.requestId)}`,{method:"DELETE"})}catch{}}candidateKey(e,t){return`${e}@${t}`}toggleCandidate(e){let t=new Set(this.expandedCandidates);t.has(e)?t.delete(e):t.add(e),this.expandedCandidates=t}selectedModelLabel(){return this.request?this.request.selectedModel||this.request.candidates?.[0]?.modelName||le(this.request):"\u2014"}buildRoutingPath(e,t){let i=new Set,n=e.map(r=>{let d=t.findIndex((c,m)=>!i.has(m)&&c.modelName===r.modelName&&c.nodeHost===r.nodeHost),l=d!==-1?t[d]:null;return d!==-1&&i.add(d),{candidate:r,attempt:l}}),a=t.filter((r,d)=>!i.has(d)).map(r=>({candidate:null,attempt:r}));return[...n,...a]}selectedCandidate(){if(!this.request)return null;let e=this.request.candidates||[],t=this.request.selectedModel,i=this.request.selectedNode;return t?e.find(n=>n.modelName===t&&(!i||n.nodeHost===i))??e[0]??null:e[0]??null}renderCandidateCard({candidate:e,attempt:t},i){let n=e?.modelName??t?.modelName??"\u2014",a=e?.nodeHost??t?.nodeHost??"",r=e?.score??null,d=this.request?.status,c=i&&(d==="waiting"||d==="running")?d:t?.status??(i?d??null:null),m=this.candidateKey(n,a),h=this.expandedCandidates.has(m)||i&&!this.expandedCandidates.has(`__collapsed_${m}`),p="b-muted",u="Skipped";i?c==="success"?(p="b-green",u="Success"):c==="running"?(p="b-blue",u="Running"):c==="waiting"?(p="b-yellow",u="Waiting"):c?(p="b-red",u=f.status(c)):(p="b-blue",u="Selected"):c&&(c==="success"?(p="b-green",u="Success"):c==="capacity"?(p="b-yellow",u="Capacity"):(p="b-red",u=f.status(c)));let v=e?.rationale?Et(e,this.request?.candidates?.[0]):r!==null?o`<div class="cand-score-only">${r.toFixed(1)}</div>`:"",$=e?.rationale?.ranking,I=$&&$.rank>1&&$.gap<0?o`<span class="rd-neg cand-gap" title="Deficit to the top-ranked candidate">−${Math.abs($.gap).toFixed(1)}</span>`:"";return o`
      <div class="cand-card ${i?"winner":""} ${h?"open":""}">
        <div class="cand-header"
          @click=${()=>{i&&!this.expandedCandidates.has(m)&&(this.expandedCandidates=new Set([...this.expandedCandidates,`__collapsed_${m}`])),this.toggleCandidate(m)}}
        >
          <div class="cand-line1">
            <span class="cand-model mono">${n}</span>
            <span class="badge ${p}">${u}</span>
          </div>
          <div class="cand-line2">
            <span class="cand-ip">${a}</span>
            <div class="cand-meta">
              ${r!==null?o`<span class="cand-score-label">score</span>
                       <span class="cand-score-val ${i?"winner":""}">${r.toFixed(1)}</span>`:""}
              ${I}
              <span class="cand-expand">▸</span>
            </div>
          </div>
        </div>
        <div class="cand-detail">
          ${v}
        </div>
      </div>
    `}renderMissingModelCard(e){return o`
      <div class="cand-card" style="opacity:0.6">
        <div class="cand-header" style="cursor:default">
          <div class="cand-line1">
            <span class="cand-model mono">${e}</span>
            <span class="badge b-red">Not found</span>
          </div>
          <div class="cand-line2">
            <span class="cand-ip muted">originally requested — rerouted to auto</span>
          </div>
        </div>
      </div>
    `}renderLatencyTimeline(e){if(!e)return"";let t=e.latency||0;if(t<=0)return"";let i=[],n=Math.max(0,e.queueWaitMs||0),a=Math.max(0,e.modelLoadMs||0),r=Math.max(0,e.executionTimeMs||t-n-a),d=0,l=(c,m,h)=>{if(m<=0||t<=0)return;let p=Math.max(2,m/t*100);i.push({label:c,value:m,pct:p,color:h})};return l("Queue",n,"var(--accent)"),l("Load",a,"var(--warning, #f59e0b)"),l("Exec",r,"var(--success, #10b981)"),i.length===0?"":o`
      <div class="latency-timeline" title="Queue + Load + Exec = Total latency">
        ${i.map(c=>o`
            <div
              class="lt-seg"
              style="width:${c.pct}%;background:${c.color}"
              aria-label="${c.label} ${f.duration(c.value)}"
            ></div>
          `)}
      </div>
      <div class="latency-legend">
        ${i.map(c=>o`
            <span class="lt-item"><span class="lt-dot" style="background:${c.color}"></span>${c.label} ${f.duration(c.value)}</span>
          `)}
      </div>
    `}renderRoutingSection(){if(!this.request)return"";let e=this.request.candidates||[],t=this.request.attempts||[];if(!e.length&&!t.length)return"";let i=this.buildRoutingPath(e,t),n=this.request.selectedModel,a=this.request.selectedNode,r=this.request.requestedModel,d=this.request.status==="waiting"||this.request.status==="running",l=n&&r&&n!==r&&!os.has(r);return o`
      <div class="detail-section">
        <div class="section-title-row">
          <h3>Routing Decision</h3>
          ${i.length>1?o`<span class="section-count">${i.length} candidates</span>`:""}
        </div>
        ${kt(e)}
        ${At(e,e[0]?this.candidateKey(e[0].modelName,e[0].nodeHost):"")}
        <div class="candidate-list">
          ${i.map(({candidate:c,attempt:m},h)=>{let p=c?.modelName??m?.modelName,u=c?.nodeHost??m?.nodeHost,v=n?p===n&&(!a||u===a):d&&h===0;return this.renderCandidateCard({candidate:c,attempt:m},v)})}
          ${l?this.renderMissingModelCard(r):""}
        </div>
      </div>
    `}renderExecutionSection(){if(!this.request)return"";let e=this.request;return o`
      <div class="detail-section">
        <h3>Execution</h3>
        <div class="metadata-compact">
          <div class="metadata-row">
            <div class="metadata-col">
              <div class="metadata-label">Latency</div>
              <div class="metadata-value">
                ${f.duration(e.latency)}
              </div>
              ${this.renderLatencyTimeline(e)}
            </div>
            <div class="metadata-col">
              <div class="metadata-label">Signals</div>
              <div class="metadata-value">
                ${wt(e.analysis||{})}
              </div>
            </div>
          </div>
          <div class="metadata-row">
            <div class="metadata-col">
              <div class="metadata-label">Tokens in</div>
              <div class="metadata-value">${e.tokensPrompt??"\u2014"}</div>
            </div>
            <div class="metadata-col">
              <div class="metadata-label">Tokens out</div>
              <div class="metadata-value">${e.tokensGenerated??0}</div>
            </div>
          </div>
          <div class="metadata-row">
            <div class="metadata-col">
              <div class="metadata-label">Input</div>
              <div class="metadata-value">${e.inputSummary||"\u2014"}</div>
            </div>
            <div class="metadata-col">
              <div class="metadata-label">Stream</div>
              <div class="metadata-value">${e.stream?"Yes":"No"}</div>
            </div>
          </div>
          <div class="metadata-row span-all">
            <div class="metadata-col">
              <div class="metadata-label">Model load</div>
              <div class="metadata-value">
                ${e.modelLoadMs>0?f.duration(e.modelLoadMs):"\u2014"}
                ${e.modelLoadMs>0?o`<span class="muted">time to load model into memory</span>`:""}
              </div>
            </div>
          </div>
        </div>
      </div>
    `}renderActionableInsights(){if(!this.request)return"";let e=!!this.request.abortReason,t=!!this.request.failureCategory,i=!!this.request.retryHint;return!e&&!t&&!i?"":o`
      <div class="detail-section">
        <h3>Insights</h3>
        <div class="detail-list">
          ${e?o`<div class="detail-row">
                <div class="detail-row-main">
                  <div class="detail-row-title">Abort reason</div>
                  <div class="detail-row-sub">${ut(this.request.abortReason)}</div>
                </div>
              </div>`:""}
          ${t?o`<div class="detail-row">
                <div class="detail-row-main">
                  <div class="detail-row-title">Failure category</div>
                  <div class="detail-row-sub">${pt(this.request.failureCategory)}</div>
                </div>
              </div>`:""}
          ${i?o`<div class="detail-row">
                <div class="detail-row-main">
                  <div class="detail-row-title">Recommended action</div>
                  <div class="detail-row-sub">${mt(this.request.retryHint)}</div>
                </div>
              </div>`:""}
        </div>
      </div>
    `}renderRequestDetails(){return this.request?o`
      ${this.renderRoutingSection()}
      ${this.renderExecutionSection()}
      ${this.renderActionableInsights()}

      <div class="detail-section">
        <h3>Conversation</h3>
        <div class="conversation-scroll">
          ${xt(this.request)}
        </div>
      </div>

      ${this.request.error?o`
            <div class="detail-section error-section">
              <h3>Error</h3>
              <div class="preview-box error-box">${this.request.error}</div>
            </div>
          `:""}
    `:o`<div class="empty">Select a request from the list.</div>`}render(){let e=this.request&&(this.request.status==="running"||this.request.status==="waiting");return o`
      <div
        class="drawer-shell ${this.open?"open":""}"
        aria-hidden=${this.open?"false":"true"}
      >
        <div class="drawer-backdrop" @click=${()=>this.emitClose()}></div>
        <aside class="drawer">
          <div class="drawer-head">
            <div>
              <div class="drawer-title">Request Details</div>
              <div class="drawer-subtitle">
                ${this.request?`${oe(this.request.endpointType)} \xB7 ${this.request.requestId}`:"Select a request from the list."}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:0.5rem">
              ${e?o`<button
                    class="drawer-terminate-btn"
                    type="button"
                    title="Terminate this request"
                    @click=${()=>this.handleTerminate()}
                  >Terminate</button>`:""}
              <button
                class="drawer-close"
                type="button"
                @click=${()=>this.emitClose()}
              >✕</button>
            </div>
          </div>
          <div class="drawer-body">${this.renderRequestDetails()}</div>
        </aside>
      </div>
    `}};globalThis.customElements.define("unified-request-drawer",xe);function ls(s=[]){let e=s.filter(n=>n.status==="running").length,t=s.filter(n=>n.status==="waiting").length,i=s.filter(n=>n.status==="failed"||n.status==="rejected").length;return o`
    <span class="badge b-blue">${s.length} tracked</span>
    <span class="badge ${e>0?"b-yellow":""}">${e} running</span>
    <span class="badge ${t>0?"b-yellow":""}">${t} waiting</span>
    <span class="badge ${i>0?"b-red":""}">${i} failed</span>
  `}var Ce=class extends b{static properties={requests:{attribute:!1},selectedRequestId:{attribute:!1},drawerOpen:{type:Boolean},collapsed:{state:!0},page:{state:!0},pageSize:{type:Number},showPreviews:{type:Boolean}};constructor(){super(),this.pageSize=ae,this.showPreviews=!0,this.requests=[],this.selectedRequestId=null,this.drawerOpen=!1,this.collapsed=!1,this.page=0}createRenderRoot(){return this}handleSelect(e){this.dispatchEvent(new CustomEvent("request-selected",{detail:{requestId:e},bubbles:!0,composed:!0}))}async handleTerminate(e,t){t.stopPropagation();try{await fetch(`/admin/requests/${encodeURIComponent(e)}`,{method:"DELETE"})}catch{}}toggleCollapsed(){this.collapsed=!this.collapsed,this.collapsed||(this.page=0)}prevPage(){this.page=Math.max(0,this.page-1)}nextPage(e){this.page=Math.min(e-1,this.page+1)}renderRequestRow(e){let t=e.status==="running"||e.status==="waiting",i=e.status==="success"?"b-green":e.status==="waiting"?"b-yellow":e.status==="running"?"b-blue":"b-red",n=$t(e),a=e.status==="waiting"?Math.max(0,Date.now()-(e.createdAt||Date.now())):0,r=this.drawerOpen&&this.selectedRequestId===e.requestId,d=ft(e),l=vt(e);return o`
      <div class="request-row ${r?"active":""}">
        <button
          class="request-row-main"
          type="button"
          @click=${()=>this.handleSelect(e.requestId)}
        >
          <!-- Status dot -->
          <span class="request-status ${gt(e.status)}"></span>

          <!-- Main content -->
          <span class="request-main">
            <span class="request-topline">
              <span class="badge">${oe(e.endpointType)}</span>
              ${d?o`<span class="badge b-blue" title="Routed to ollama.com cloud">☁ cloud</span>`:""}
              <span class="request-route">${e.requestedModel||"auto"}</span>
              <span class="mono request-target">→ ${le(e)}</span>
            </span>
            ${l?o`<span class="request-inline-error" title=${l}>${l.length>80?l.slice(0,79)+"\u2026":l}</span>`:this.showPreviews?o`<span class="request-preview">${Ae(e)}</span>`:""}
            <span class="request-meta">
              ${n.map((c,m)=>o`
                ${m>0?o`<span class="request-meta-dot"></span>`:""}
                <span class="request-meta-item">${c}</span>
              `)}
            </span>
          </span>

          <!-- Side: badge + timing -->
          <span class="request-side">
            <span class="request-side-top">
              <span class="badge ${i}">${f.status(e.status)}</span>
            </span>
            <span class="request-side-bottom">
              ${a>0?o`<span class="mono muted">waiting ${f.duration(a)}</span>`:""}
              ${e.queueWaitMs>0&&e.status!=="waiting"?o`<span class="mono muted">queue ${f.duration(e.queueWaitMs)}</span>`:""}
              ${e.latency>0?o`<span class="mono muted">took ${f.duration(e.latency)}</span>`:""}
              <span class="mono muted">${f.ago(e.finishedAt||e.createdAt)}</span>
            </span>
          </span>
        </button>

        ${t?o`
              <button
                class="request-terminate-btn"
                type="button"
                title="Terminate request"
                @click=${c=>this.handleTerminate(e.requestId,c)}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2.5"
                  stroke-linecap="round" stroke-linejoin="round"
                  aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            `:""}
      </div>
    `}render(){let e=Math.max(1,Math.ceil(this.requests.length/this.pageSize));this.page>=e&&(this.page=e-1);let t=this.page*this.pageSize,i=this.requests.slice(t,t+this.pageSize);return o`
      <section class="requests-shell panel">
        <!--
          Panel head mirrors node-card header layout:
            row 1: [title .................. chevron]
            row 2: [badges                         ]
        -->
        <button
          class="panel-head panel-head--btn"
          type="button"
          @click=${this.toggleCollapsed}
        >
          <div class="panel-head-inner">
            <div class="panel-head-top">
              <span class="panel-title">Recent Requests</span>
              <span
                class="panel-collapse-icon"
                style="transform:rotate(${this.collapsed?"-90deg":"0deg"})"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2"
                  stroke-linecap="round" stroke-linejoin="round"
                  aria-hidden="true">
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </span>
            </div>
            <div class="panel-head-badges">
              ${ls(this.requests)}
            </div>
          </div>
        </button>

        ${this.collapsed?"":o`
          <div class="request-list">
            ${i.length?i.map(n=>this.renderRequestRow(n)):o`<div class="empty">No requests received yet.</div>`}
          </div>
          ${e>1?o`
            <div class="request-pager">
              <button class="pager-btn" type="button"
                ?disabled=${this.page===0}
                @click=${()=>this.prevPage()}>&#8249;</button>
              <span class="pager-label">${this.page+1} / ${e}</span>
              <button class="pager-btn" type="button"
                ?disabled=${this.page===e-1}
                @click=${()=>this.nextPage(e)}>&#8250;</button>
            </div>
          `:""}
        `}
      </section>
    `}};globalThis.customElements.define("request-panel",Ce);var F=(s,e)=>{let t=s._$AN;if(t===void 0)return!1;for(let i of t)i._$AO?.(e,!1),F(i,e);return!0},he=s=>{let e,t;do{if((e=s._$AM)===void 0)break;t=e._$AN,t.delete(s),s=e}while(t?.size===0)},Ct=s=>{for(let e;e=s._$AM;s=e){let t=e._$AN;if(t===void 0)e._$AN=t=new Set;else if(t.has(s))break;t.add(s),hs(e)}};function ds(s){this._$AN!==void 0?(he(this),this._$AM=s,Ct(this)):this._$AM=s}function cs(s,e=!1,t=0){let i=this._$AH,n=this._$AN;if(n!==void 0&&n.size!==0)if(e)if(Array.isArray(i))for(let a=t;a<i.length;a++)F(i[a],!1),he(i[a]);else i!=null&&(F(i,!1),he(i));else F(this,s)}var hs=s=>{s.type==w.CHILD&&(s._$AP??=cs,s._$AQ??=ds)},ue=class extends E{constructor(){super(...arguments),this._$AN=void 0}_$AT(e,t,i){super._$AT(e,t,i),Ct(this),this.isConnected=e._$AU}_$AO(e,t=!0){e!==this.isConnected&&(this.isConnected=e,e?this.reconnected?.():this.disconnected?.()),t&&(F(this,e),he(this))}setValue(e){if(te(this._$Ct))this._$Ct._$AI(e,this);else{let t=[...this._$Ct._$AH];t[this._$Ci]=e,this._$Ct._$AI(t,this,0)}}disconnected(){}reconnected(){}};var Mt=()=>new Te,Te=class{},Me=new WeakMap,Tt=q(class extends ue{render(s){return g}update(s,[e]){let t=e!==this.G;return t&&this.G!==void 0&&this.rt(void 0),(t||this.lt!==this.ct)&&(this.G=e,this.ht=s.options?.host,this.rt(this.ct=s.element)),g}rt(s){if(this.isConnected||(s=void 0),typeof this.G=="function"){let e=this.ht??globalThis,t=Me.get(e);t===void 0&&(t=new WeakMap,Me.set(e,t)),t.get(this.G)!==void 0&&this.G.call(this.ht,void 0),t.set(this.G,s),s!==void 0&&this.G.call(this.ht,s)}else this.G.value=s}get lt(){return typeof this.G=="function"?Me.get(this.ht??globalThis)?.get(this.G):this.G?.value}disconnected(){this.lt===this.ct&&this.rt(void 0)}reconnected(){this.rt(this.ct)}});var Re=q(class extends E{constructor(s){if(super(s),s.type!==w.PROPERTY&&s.type!==w.ATTRIBUTE&&s.type!==w.BOOLEAN_ATTRIBUTE)throw Error("The `live` directive is not allowed on child or event bindings");if(!te(s))throw Error("`live` bindings can only contain a single expression")}render(s){return s}update(s,[e]){if(e===y||e===g)return e;let t=s.element,i=s.name;if(s.type===w.PROPERTY){if(e===t[i])return y}else if(s.type===w.BOOLEAN_ATTRIBUTE){if(!!e===t.hasAttribute(i))return y}else if(s.type===w.ATTRIBUTE&&t.getAttribute(i)===e+"")return y;return se(s),e}});var z="ollama-router.dashboard.v1",pe={requestsPerPage:ae,showRequestPreviews:!0,showOfflineNodes:!0};function Pe(){let s;try{s=JSON.parse(localStorage.getItem(z))}catch{}return{requestsPerPage:Number.isInteger(s?.requestsPerPage)&&s.requestsPerPage>=1&&s.requestsPerPage<=100?s.requestsPerPage:pe.requestsPerPage,showRequestPreviews:typeof s?.showRequestPreviews=="boolean"?s.showRequestPreviews:!0,showOfflineNodes:typeof s?.showOfflineNodes=="boolean"?s.showOfflineNodes:!0}}var C={routing:{title:"Routing",description:"Control how the router handles incoming requests.",icon:"M4 6h9a4 4 0 0 1 4 4v8m-4-4 4 4 4-4M4 18h3a4 4 0 0 0 4-4V6",fields:[{key:"maxConcurrentPerNode",label:"Concurrent requests per node",help:"Maximum simultaneous requests on each local node. Cloud nodes have no cap.",unit:"requests"},{key:"inferenceTimeout",label:"Inference timeout",help:"How long to wait for a response or the next chunk. Set to 0 to disable.",unit:"seconds",scale:1e3,min:0},{key:"fallbackToAuto",label:"Automatic model fallback",help:"Use auto routing when a requested model is unknown.",toggle:!0}]},discovery:{title:"Discovery",description:"Set how often the router checks nodes and searches the network.",icon:"M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14",fields:[{key:"discoveryInterval",label:"Node probe interval",help:"Refresh health and model inventories for known nodes.",unit:"seconds",scale:1e3},{key:"autoDiscover",label:"Automatic network discovery",help:"Scan the local network for Ollama nodes in the background.",toggle:!0},{key:"networkScanInterval",label:"Initial scan interval",help:"Time between automatic scans while looking for a remote node.",unit:"seconds",scale:1e3},{key:"networkScanIntervalActive",label:"Connected scan interval",help:"Time between automatic scans once a remote node is known.",unit:"seconds",scale:1e3}]},display:{title:"Dashboard display",description:"These preferences apply to this browser.",icon:"M3 4h18v13H3zM12 17v4m-5 0h10",fields:[{key:"requestsPerPage",label:"Requests per page",help:"Number of entries on each page of Recent Requests.",unit:"requests",max:100},{key:"showRequestPreviews",label:"Request previews",help:"Show the preview line below each request in the list.",toggle:!0},{key:"showOfflineNodes",label:"Offline nodes",help:"Include unreachable nodes in the dashboard inventory.",toggle:!0}]},installation:{title:"Installation",description:"These values come from the router\u2019s startup configuration.",icon:"M3 4h18v6H3zM3 14h18v6H3zM6 7h1m-1 10h1"}};function us(s){return o`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${s}></path></svg>`}function qe(s,e){let t=s!=null&&!Object.hasOwn(C,s)?"routing":s;return o`<nav class="settings-nav" aria-label="Settings sections">
    ${Object.entries(C).map(([i,n])=>o`<a href=${"#settings/"+i}
      aria-current=${t===i?"page":g}>
      ${us(n.icon)}<span>${n.title}</span>
      ${e.includes(i)?o`<span class="settings-dirty" title="Unsaved changes" aria-label="Unsaved changes">•</span>`:g}
    </a>`)}
  </nav>`}var Oe=class extends b{static properties={section:{attribute:!1},preferences:{attribute:!1},snapshot:{state:!0},edits:{state:!0},loading:{state:!0},saving:{state:!0},loadError:{state:!0},feedback:{state:!0},fieldErrors:{state:!0}};constructor(){super(),this.section="routing",this.preferences=pe,this.edits={},this.feedback={},this.fieldErrors={}}createRenderRoot(){return this}connectedCallback(){super.connectedCallback(),this.load()}async load(){if(!(this.loading||this.saving)){this.loading=!0,this.loadError="";try{let e=await fetch("/admin/settings",{cache:"no-store"});if(!e.ok)throw new Error(`Could not load router settings (HTTP ${e.status}).`);this.snapshot=await e.json()}catch(e){this.loadError=e.message}finally{this.loading=!1}}}get dirtySections(){return Object.keys(C).filter(e=>C[e].fields?.some(t=>Object.hasOwn(this.edits,t.key)))}updated(e){e.has("edits")&&this.dispatchEvent(new CustomEvent("settings-draft-change",{detail:this.dirtySections}))}get active(){return Object.hasOwn(C,this.section)?this.section:"routing"}get values(){return this.active==="display"?this.preferences:this.snapshot?.values}get defaults(){return this.active==="display"?pe:this.snapshot?.defaults}rawValue(e,t){return e.toggle?t[e.key]:String(t[e.key]/(e.scale??1))}edit(e,t){let i={...this.edits};t===this.rawValue(e,this.values)?delete i[e.key]:i[e.key]=t,this.edits=i,this.feedback={...this.feedback,[this.active]:""}}checkField(e){let t=e.validationMessage;this.fieldErrors[e.name]!==t&&(this.fieldErrors={...this.fieldErrors,[e.name]:t})}resetDraft(e){for(let t of C[this.active].fields)this.edit(t,this.rawValue(t,e?this.defaults:this.values)),this.fieldErrors={...this.fieldErrors,[t.key]:""}}async save(e){if(e.preventDefault(),this.saving)return;let t=this.active,i={};for(let n of C[t].fields){if(!Object.hasOwn(this.edits,n.key))continue;let a=this.edits[n.key];i[n.key]=n.toggle?a:Math.round(Number(a)*(n.scale??1))}if(Object.keys(i).length){this.saving=!0;try{if(t==="display"){let a={...this.preferences,...i};localStorage.setItem(z,JSON.stringify(a)),this.dispatchEvent(new CustomEvent("preferences-saved",{detail:a}))}else{let a=await fetch("/admin/settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(i)});if(!a.ok){let r=await a.json().catch(()=>({}));throw new Error(r.error||`Could not save settings (HTTP ${a.status}).`)}this.snapshot=await a.json()}let n={...this.edits};for(let a of Object.keys(i))delete n[a];this.edits=n,this.feedback={...this.feedback,[t]:"Changes saved."}}catch(n){this.feedback={...this.feedback,[t]:t==="display"?"Could not save preferences to browser storage.":n.message}}finally{this.saving=!1}}}renderField(e){let{key:t,label:i,help:n,toggle:a,unit:r,scale:d=1,min:l=1,max:c=2147483647}=e,m=this.edits[t]??this.rawValue(e,this.values),h=`${t}-help`,p=this.fieldErrors[t];return o`<div class="setting-row">
      <div class="setting-copy"><label for=${t}>${i}</label><p id=${h}>${n}</p></div>
      ${a?o`<input class="setting-switch" id=${t} name=${t} type="checkbox"
        aria-describedby=${h} .checked=${Re(m)} @input=${u=>this.edit(e,u.target.checked)}>`:o`<div class="setting-number"><input type="number" id=${t} name=${t} .value=${Re(m)}
          required min=${l/d} max=${c/d} step=${1/d} aria-invalid=${p?"true":"false"}
          aria-describedby=${h+" "+t+"-unit"+(p?" "+t+"-error":"")}
          @invalid=${u=>this.checkField(u.target)} @blur=${u=>this.checkField(u.target)}
          @input=${u=>{this.edit(e,u.target.value),p&&this.checkField(u.target)}}>
          <span id=${t+"-unit"}>${r}</span>
          ${p?o`<small id=${t+"-error"}>${p}</small>`:g}</div>`}
    </div>`}renderPanel(e){if(this.active!=="display"&&(this.loading||this.loadError||!this.snapshot))return o`<div class="settings-placeholder" role="status">${this.loadError||"Loading settings\u2026"}
        ${this.loadError?o`<button type="button" class="settings-button" @click=${this.load}>Retry</button>`:g}</div>`;if(this.active==="installation"){let{port:n,configuredNodes:a,cloudConfigured:r}=this.snapshot.installation;return o`<dl class="installation-list">
        <div><dt>Listening port</dt><dd>${n}</dd></div>
        <div><dt>Configured nodes</dt><dd>${a}</dd></div>
        <div><dt>Ollama Cloud credentials</dt><dd>${r?"Configured":"Not configured"}</dd></div>
      </dl>`}let t=e.fields.some(n=>Object.hasOwn(this.edits,n.key)),i=e.fields.every(n=>(this.edits[n.key]??this.rawValue(n,this.values))===this.rawValue(n,this.defaults));return o`<form aria-labelledby="settings-panel-title" @submit=${this.save}>
      <fieldset ?disabled=${this.saving}><legend class="settings-sr-only">${e.title}</legend>
        ${e.fields.map(n=>this.renderField(n))}
      </fieldset>
      <div class="settings-actions">
        <button type="button" class="settings-reset" ?disabled=${this.saving||i}
          @click=${()=>this.resetDraft(!0)}>Restore defaults</button>
        <button type="button" class="settings-button" ?disabled=${!t||this.saving}
          @click=${()=>this.resetDraft(!1)}>Discard</button>
        <button type="submit" class="settings-button settings-primary" ?disabled=${!t||this.saving}>
          ${this.saving?"Saving\u2026":"Save changes"}</button>
      </div>
      <p class="settings-feedback" role="status">${this.feedback[this.active]||(t?"Unsaved changes":"")}</p>
    </form>`}render(){let e=C[this.active];return o`<div class="settings-wrap">
      <h2 class="settings-title">Settings</h2>
      <div class="settings-layout">
        ${qe(this.active,this.dirtySections)}
        <section class="panel settings-panel" aria-labelledby="settings-panel-title">
          <div class="settings-heading"><h3 id="settings-panel-title">${e.title}</h3><p>${e.description}</p></div>
          ${this.renderPanel(e)}
        </section>
      </div>
    </div>`}};customElements.define("settings-view",Oe);var Ne=class extends b{static properties={section:{attribute:!1},dirtySections:{attribute:!1},scanControls:{attribute:!1},mobile:{state:!0},expanded:{state:!0}};layout=matchMedia("(max-width: 720px)");dialog=Mt();constructor(){super(),this.dirtySections=[],this.expanded=!1}createRenderRoot(){return this}connectedCallback(){super.connectedCallback(),this.mobile=this.layout.matches,this.layout.addEventListener("change",this.onLayoutChange),window.addEventListener("hashchange",this.closeMenu)}disconnectedCallback(){super.disconnectedCallback(),this.layout.removeEventListener("change",this.onLayoutChange),window.removeEventListener("hashchange",this.closeMenu),this.closeMenu()}onLayoutChange=async e=>{let t=this.contains(document.activeElement);this.closeMenu(),this.expanded=!1,this.mobile=e.matches,await this.updateComplete,t&&this.querySelector(".menu-trigger, .header-nav [aria-current]")?.focus()};openMenu(){this.dialog.value.showModal(),this.expanded=!0}closeMenu=()=>{this.dialog.value?.close()};onTouchStart(e){this.startTouch=e.touches.length===1?e.touches[0]:null}onTouchEnd(e){let t=this.startTouch;if(this.startTouch=null,!t||e.touches.length)return;let i=e.changedTouches[0],n=t.clientX-i.clientX;n>60&&n>Math.abs(t.clientY-i.clientY)*2&&(e.cancelable&&e.preventDefault(),this.closeMenu())}render(){let e=this.section!=null,t=o`<nav class="header-nav" aria-label="Main navigation">
      <a class="nav-tab ${e?"":"active"}" href="#dashboard"
        aria-current=${e?g:"page"}>Dashboard</a>
      <a class="nav-tab ${e?"active":""}" href="#settings"
        aria-current=${e?"page":g}>Settings</a>
    </nav>`;return this.mobile?o`
      <button type="button" class="menu-trigger menu-icon-button" aria-label="Open menu"
        aria-controls="mobile-menu" aria-haspopup="dialog" aria-expanded=${String(this.expanded)}
        @click=${this.openMenu}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
      </button>
      <dialog id="mobile-menu" class="mobile-menu" aria-labelledby="mobile-menu-title"
        ${Tt(this.dialog)} @close=${()=>{this.expanded=this.dialog.value?.open??!1}}
        @click=${i=>{(i.target===i.currentTarget||i.target.closest("a[href]"))&&this.closeMenu()}}>
        <div class="menu-sheet" @touchstart=${this.onTouchStart} @touchend=${this.onTouchEnd}
          @touchcancel=${()=>{this.startTouch=null}}>
          <div class="menu-heading">
            <h2 id="mobile-menu-title">Menu</h2>
            <button type="button" class="menu-icon-button" autofocus aria-label="Close menu" @click=${this.closeMenu}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
            </button>
          </div>
          ${t}
          ${qe(this.section,this.dirtySections)}
          ${this.scanControls}
        </div>
      </dialog>`:o`${t}${this.scanControls}`}};customElements.define("dashboard-navigation",Ne);var ps={connected:"Live",reconnecting:"Reconnecting\u2026",disconnected:"Error",connecting:"Connecting\u2026"},Le=class extends b{static properties={settingsSection:{state:!0},dirtySettingsSections:{state:!0},preferences:{state:!0},wsState:{state:!0},payload:{state:!0},selectedRequestId:{state:!0},drawerOpen:{state:!0},scanInProgress:{state:!0},rescanMessage:{state:!0},_forceOverride:{state:!0},_clearingOverride:{state:!0}};constructor(){super(),this.dirtySettingsSections=[],this.preferences=Pe(),this._navigate=()=>{let[e,t="routing"]=location.hash.split("/"),i=e==="#settings";i&&this.settingsSection==null&&(this.closeDrawer(),this.querySelector("settings-view")?.load()),this.settingsSection=i?t:null,i&&(this._visitedSettings=!0),document.title=`Ollama Router \xB7 ${i?"Settings":"Dashboard"}`},this._syncPreferences=e=>{(e.key===z||e.key===null)&&(this.preferences=Pe())},this.wsState="connecting",this.payload={timestamp:0,nodes:{},requests:[],scan:{},cloudUsage:null},this.selectedRequestId=null,this.drawerOpen=!1,this.scanInProgress=!1,this.rescanMessage="",this._forceOverride=null,this._clearingOverride=!1,this.ws=null,this.retryTimer=null}updated(){this.dispatchEvent(new Event("syntax-highlight",{bubbles:!0,composed:!0}))}createRenderRoot(){return this}connectedCallback(){super.connectedCallback(),this._navigate(),globalThis.addEventListener("hashchange",this._navigate),globalThis.addEventListener("storage",this._syncPreferences),this.connect(),this.addEventListener("force-model-set",e=>{this._forceOverride={model:e.detail.model,expiresAt:e.detail.expiresAt}}),this.addEventListener("force-model-cleared",()=>{this._forceOverride=null})}disconnectedCallback(){super.disconnectedCallback(),globalThis.removeEventListener("hashchange",this._navigate),globalThis.removeEventListener("storage",this._syncPreferences),this.retryTimer&&clearTimeout(this.retryTimer),this.ws&&this.ws.close()}connect(){let e=globalThis.location.protocol==="https:"?"wss":"ws";this.ws=new globalThis.WebSocket(`${e}://${globalThis.location.host}/ws`),this.ws.onopen=()=>{this.wsState="connected"},this.ws.onclose=()=>{this.wsState="reconnecting",this.retryTimer=setTimeout(()=>this.connect(),3e3)},this.ws.onerror=()=>{this.wsState="disconnected"},this.ws.onmessage=t=>{try{let i=JSON.parse(t.data);i.type==="inventory"&&(this.payload=i.data,this._forceOverride=i.data.forceOverride??null,this.selectedRequestId&&!this.requests.some(n=>n.requestId===this.selectedRequestId)&&(this.selectedRequestId=null,this.drawerOpen=!1))}catch{}}}get nodes(){return Object.values(this.payload.nodes||{})}get requests(){return this.payload.requests||[]}get summary(){return yt(this.nodes)}get scanStatus(){let e=this.payload.scan||{};return Number.isFinite(e.lastScanAgo)?e.lastScanAgo===-1?"Never scanned":`Scanned ${this._formatTime(e.lastScanAgo)} ago`:"Last scan unavailable"}_formatTime(e){if(e<0)return"never";if(e<1e3)return"now";let t=Math.floor(e/1e3);if(t<60)return`${t}s`;let i=Math.floor(t/60);return i<60?`${i}m`:`${Math.floor(i/60)}h`}get selectedRequest(){let e=this.requests.find(t=>t.requestId===this.selectedRequestId);return e?e.hasMessages&&this.#t&&this.#t.requestId===e.requestId?{...e,...this.#t}:e:(this.#t=null,null)}#t=null;#e=null;openRequest(e){this.selectedRequestId=e,this.drawerOpen=!0,this.#i(0)}closeDrawer(){this.drawerOpen=!1,this.#e&&(clearInterval(this.#e),this.#e=null)}async#i(e=0){this.#e&&(clearInterval(this.#e),this.#e=null),await this.#s(),this.drawerOpen&&(this.#e=setInterval(()=>{this.drawerOpen&&this.#s()},2e3))}async#s(){let e=this.selectedRequestId;if(e)try{let t=await fetch(`/admin/requests/${encodeURIComponent(e)}`,{cache:"no-store"});if(!t.ok)return;let i=await t.json();if(i?.requestId!==e||e!==this.selectedRequestId)return;this.#t=i,this.requestUpdate()}catch{}}onRescanClick=async()=>{if(!this.scanInProgress){this.scanInProgress=!0,this.rescanMessage="";try{let e=await fetch("/admin/discovery/scan-now",{method:"POST",headers:{"Content-Type":"application/json"}});if(!e.ok)throw new Error(`Scan failed: ${e.statusText}`);let t=await e.json();this.rescanMessage=`Scan complete: ${t.nodeCount} nodes found`,setTimeout(()=>{this.rescanMessage=""},3e3)}catch(e){this.rescanMessage=`Scan error: ${e.message}`,setTimeout(()=>{this.rescanMessage=""},5e3)}finally{this.scanInProgress=!1}}};async _clearForceOverride(){if(!this._clearingOverride){this._clearingOverride=!0;try{await fetch("/admin/force-model",{method:"DELETE"}),this._forceOverride=null}catch{}finally{this._clearingOverride=!1}}}handleRequestSelected(e){this.openRequest(e.detail.requestId)}_renderForceOverrideBanner(){if(!this._forceOverride)return"";let{model:e,expiresAt:t}=this._forceOverride,i=t-Date.now(),n=Math.floor(i/1e3/60),a=i<=0?"expired":n<1?"<1m":`~${n}m`;return o`
      <div class="force-override-banner">
        <span class="force-override-icon">▶</span>
        <span class="force-override-label">
          Next request forced to <strong>${e}</strong>
          <span class="force-override-ttl"> &mdash; expires in ${a}</span>
        </span>
        <button
          class="force-override-cancel"
          ?disabled=${this._clearingOverride}
          @click=${this._clearForceOverride}
          title="Cancel forced model override"
        >✕ Cancel</button>
      </div>
    `}renderScanControls(){return o`
      <div class="scan-status">
        <span class="scan-text">${this.scanStatus}</span>
        <button type="button" class="rescan-btn ${this.scanInProgress?"scanning":""}"
          @click=${this.onRescanClick} ?disabled=${this.scanInProgress}
          title="Trigger immediate network scan">
          <span class="rescan-icon" aria-hidden="true">↻</span>
          <span class="rescan-label">${this.scanInProgress?"Scanning...":"Rescan"}</span>
        </button>
        ${this.rescanMessage?o`<span class="rescan-message">${this.rescanMessage}</span>`:g}
      </div>`}render(){let e=ps[this.wsState],t=this.settingsSection!=null,i=this.preferences.showOfflineNodes?this.nodes:this.nodes.filter(r=>r.reachable),n=this.summary,a=this.payload.cloudUsage??null;return o`
      <header>
        <div class="logo">
          <img
            class="logo-icon"
            src="/dashboard-assets/logo.svg"
            alt="Ollama Router"
            width="32"
            height="32"
          />
          <h1>Ollama Router</h1>
        </div>
        <dashboard-navigation
          .section=${this.settingsSection}
          .dirtySections=${this.dirtySettingsSections}
          .scanControls=${this.renderScanControls()}
        ></dashboard-navigation>
        <div class="ws-status" role="status" aria-label="Connection status" title=${e}>
          <span class="dot ${this.wsState}" aria-hidden="true"></span>
          <span class="ws-status-label">${e}</span>
        </div>
      </header>

      <main ?hidden=${t}>
        ${this._renderForceOverrideBanner()}

        <dashboard-summary .summary=${n}></dashboard-summary>

        <request-panel
          .requests=${this.requests}
          .pageSize=${this.preferences.requestsPerPage}
          .showPreviews=${this.preferences.showRequestPreviews}
          .selectedRequestId=${this.selectedRequestId}
          .drawerOpen=${this.drawerOpen}
          @request-selected=${this.handleRequestSelected}
        ></request-panel>

        <div class="nodes">
          ${i.length?lt(i,r=>r.host,r=>o`<node-card
                    .node=${r}
                    .forcedModel=${this._forceOverride?.model??null}
                    .cloudUsage=${r.cloud?a:null}
                  ></node-card>`):o`<div class="empty">${this.nodes.length?"Offline nodes are hidden by your display preferences.":"No nodes configured."}</div>`}
        </div>

        <div class="footer">
          Last update:
          ${this.payload.timestamp?new Date(this.payload.timestamp).toLocaleTimeString():"\u2014"}
        </div>
      </main>

      ${this._visitedSettings?o`<main class="settings-main" ?hidden=${!t}>
        <settings-view .section=${this.settingsSection??"routing"} .preferences=${this.preferences}
          @settings-draft-change=${r=>{this.dirtySettingsSections=r.detail}}
          @preferences-saved=${r=>{this.preferences=r.detail}}></settings-view>
      </main>`:g}

      <unified-request-drawer
        .open=${this.drawerOpen}
        .request=${this.selectedRequest}
        @drawer-close=${this.closeDrawer}
      ></unified-request-drawer>
    `}};globalThis.customElements.define("router-dashboard",Le);
/*! Bundled license information:

@lit/reactive-element/css-tag.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

@lit/reactive-element/reactive-element.js:
lit-html/lit-html.js:
lit-element/lit-element.js:
lit-html/directive.js:
lit-html/directives/repeat.js:
lit-html/async-directive.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

lit-html/is-server.js:
  (**
   * @license
   * Copyright 2022 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

lit-html/directive-helpers.js:
lit-html/directives/ref.js:
lit-html/directives/live.js:
  (**
   * @license
   * Copyright 2020 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)
*/

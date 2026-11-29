import { productDetailSchema, productListSchema, catalogOptionsSchema, type DefinitionKind, type ProductDetail } from '@yascai/shared';
import { request } from './api';
export async function getProducts(){return productListSchema.parse(await (await request('/api/products')).json());}
export async function getProduct(id:string){return productDetailSchema.parse(await (await request('/api/products/'+id)).json());}
export async function getCatalogOptions(){return catalogOptionsSchema.parse(await (await request('/api/products/options')).json());}
export async function createProduct(input:unknown,csrfToken:string){return productDetailSchema.parse(await (await request('/api/products',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(input)})).json());}
export async function actOnDefinition(input:{productId:string;kind:DefinitionKind;id:string;action:string;idempotencyKey:string;reason:string;evidenceReference?:string},csrfToken:string):Promise<ProductDetail>{
 const {productId,kind,id,action,...body}=input;
 return productDetailSchema.parse(await (await request(`/api/products/${productId}/definitions/${kind}/${id}/${action}`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(body)})).json());
}

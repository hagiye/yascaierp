import { BadRequestException, Body, Controller, Get, Inject, Module, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { bomInputSchema, qcInputSchema, templateInputSchema, productInputSchema, definitionKindSchema, versionActionSchema, reviewInputSchema } from '@yascai/shared';
import { RequirePermissions } from '../auth/access.guard.js';
import type { AuthRequest } from '../auth/http.js';
import { DatabaseModule } from '../database.service.js';
import { CatalogService } from './catalog.service.js';
function parse<T>(schema:z.ZodType<T>,body:unknown):T{const p=schema.safeParse(body);if(!p.success)throw new BadRequestException(p.error.issues.map(i=>i.message).join('; '));return p.data;}
@Controller('products')
export class CatalogController {
 constructor(@Inject(CatalogService) private readonly catalog:CatalogService){}
 @Get() @RequirePermissions('catalog.read') list(){return this.catalog.list();}
 @Get('options') @RequirePermissions('catalog.read') options(){return this.catalog.options();}
 @Get(':productId') @RequirePermissions('catalog.read') detail(@Param('productId',new ParseUUIDPipe()) productId:string){return this.catalog.detail(productId);}
 @Post() @RequirePermissions('catalog.write') create(@Body() body:unknown,@Req() req:AuthRequest){return this.catalog.createProduct(parse(productInputSchema,body),req.auth!.user);}
 @Post(':productId/boms') @RequirePermissions('catalog.write') bom(@Param('productId',new ParseUUIDPipe()) p:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.createBom(p,parse(bomInputSchema,b),r.auth!.user);}
 @Post(':productId/specifications') @RequirePermissions('catalog.write') qc(@Param('productId',new ParseUUIDPipe()) p:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.createQC(p,parse(qcInputSchema,b),r.auth!.user);}
 @Post(':productId/templates') @RequirePermissions('catalog.write') template(@Param('productId',new ParseUUIDPipe()) p:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.createTemplate(p,parse(templateInputSchema,b),r.auth!.user);}
 @Post(':productId/definitions/:kind/:id/clone') @RequirePermissions('catalog.write') clone(@Param('productId',new ParseUUIDPipe()) p:string,@Param('kind') k:string,@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.clone(p,parse(definitionKindSchema,k),id,parse(versionActionSchema,b),r.auth!.user);}
 @Post(':productId/definitions/:kind/:id/submit') @RequirePermissions('catalog.write') submit(@Param('productId',new ParseUUIDPipe()) p:string,@Param('kind') k:string,@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.transition(p,parse(definitionKindSchema,k),id,'submit',parse(versionActionSchema,b),r.auth!.user);}
 @Post(':productId/definitions/:kind/:id/approve-production') @RequirePermissions('catalog.approve-production') production(@Param('productId',new ParseUUIDPipe()) p:string,@Param('kind') k:string,@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.transition(p,parse(definitionKindSchema,k),id,'approve-production',parse(reviewInputSchema,b),r.auth!.user);}
 @Post(':productId/definitions/:kind/:id/approve-qa') @RequirePermissions('catalog.approve-qa') qa(@Param('productId',new ParseUUIDPipe()) p:string,@Param('kind') k:string,@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.transition(p,parse(definitionKindSchema,k),id,'approve-qa',parse(reviewInputSchema,b),r.auth!.user);}
 @Post(':productId/definitions/:kind/:id/reject') @RequirePermissions('catalog.write') reject(@Param('productId',new ParseUUIDPipe()) p:string,@Param('kind') k:string,@Param('id',new ParseUUIDPipe()) id:string,@Body() b:unknown,@Req() r:AuthRequest){return this.catalog.transition(p,parse(definitionKindSchema,k),id,'reject',parse(reviewInputSchema,b),r.auth!.user);}
}
@Module({imports:[DatabaseModule],controllers:[CatalogController],providers:[CatalogService],exports:[CatalogService]})
export class CatalogModule {}

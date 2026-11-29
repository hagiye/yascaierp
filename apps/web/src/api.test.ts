import { afterEach, expect, it, vi } from 'vitest';
import { getHealth, getReadiness } from './api';
afterEach(()=>vi.unstubAllGlobals());
it('uses the API health endpoint and validates the response',async()=>{
 const fetchMock=vi.fn().mockResolvedValue({ok:true,json:async()=>({status:'ok',service:'yascai-api'})});
 vi.stubGlobal('fetch',fetchMock);
 await expect(getHealth()).resolves.toEqual({status:'ok',service:'yascai-api'});
 expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/health');
 fetchMock.mockResolvedValue({ok:true,json:async()=>({status:'ok',service:'incorrect'})});
 await expect(getHealth()).rejects.toThrow();
});
it('rejects unavailable database readiness instead of showing success',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,status:503}));
 await expect(getReadiness()).rejects.toThrow('Database unavailable');
});
it('uses credentialed sessions and only treats HTTP 401 as signed out',async()=>{
 const {getSession,logout}=await import('./api');const fetchMock=vi.fn().mockResolvedValue({ok:false,status:401});vi.stubGlobal('fetch',fetchMock);
 await expect(getSession()).resolves.toBeNull();expect(fetchMock).toHaveBeenCalledWith('/api/auth/me',expect.objectContaining({credentials:'include'}));
 fetchMock.mockResolvedValue({ok:false,status:503});await expect(getSession()).rejects.toThrow();fetchMock.mockResolvedValue({ok:true,status:204});await logout('a'.repeat(64));expect(fetchMock).toHaveBeenLastCalledWith('/api/auth/logout',expect.objectContaining({method:'POST',headers:{'X-CSRF-Token':'a'.repeat(64)},credentials:'include'}));
});

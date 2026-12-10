import { AuditoriaController } from './auditoria.controller';
import { AuditoriaService } from './auditoria.service';
import { DbContextService } from '../common/db-context.service';

describe('AuditoriaController', () => {
  it('verificar delega pra AuditoriaService.verificarCadeia com a tx da requisicao (app_admin)', async () => {
    const resultadoEsperado = { totalLinhas: 3, integra: true, primeiraQuebraId: null, detalhe: null };
    const auditoria = { verificarCadeia: jest.fn().mockResolvedValue(resultadoEsperado) };
    const tx = { marcador: 'tx-da-requisicao' };
    const dbContext = new DbContextService();
    dbContext.tx = tx as never;

    const controller = new AuditoriaController(auditoria as unknown as AuditoriaService, dbContext);

    await expect(controller.verificar()).resolves.toEqual(resultadoEsperado);
    expect(auditoria.verificarCadeia).toHaveBeenCalledWith(tx);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  alvoGerenciavelNoXgestao,
  bloqueioAtivacao,
  camposDeCriacao,
  perfilAdministrador,
  podeGerenciarAdministradores,
} from '@features/xgestao/admin/lib/administradores';
import { adminEscopoPodeAcessar } from '@features/auth/api/admin-scope';
import { classeTamanhoValor } from '@features/xgestao/components/painel/IndicadorCard';
import { formatCurrency } from '@shared/lib/formatters';

describe('administradores do xgestão', () => {
  it('só o superadmin gerencia', () => {
    assert.equal(podeGerenciarAdministradores({ role: 'superadmin' }), true);
    assert.equal(podeGerenciarAdministradores({ role: 'admin' }), false);
    assert.equal(podeGerenciarAdministradores({ role: 'empreiteiro' }), false);
    assert.equal(podeGerenciarAdministradores(null), false);
  });

  it('admin criado aqui fica preso ao xgestão; superadmin é global', () => {
    assert.deepEqual(camposDeCriacao('admin'), { role: 'admin', adminEscopo: 'xgestao', canManageUsers: false });
    assert.deepEqual(camposDeCriacao('superadmin'), { role: 'superadmin', adminEscopo: 'global', canManageUsers: false });
  });

  it('admin global (marketplace) aparece mas não é gerenciado aqui', () => {
    assert.equal(alvoGerenciavelNoXgestao({ id: '1', role: 'admin', adminEscopo: 'global' }), false);
    assert.equal(alvoGerenciavelNoXgestao({ id: '1', role: 'admin', adminEscopo: null }), false);
    assert.equal(alvoGerenciavelNoXgestao({ id: '1', role: 'admin', adminEscopo: 'xgestao' }), true);
    assert.equal(alvoGerenciavelNoXgestao({ id: '1', role: 'superadmin' }), true);
    assert.equal(alvoGerenciavelNoXgestao({ id: '1', role: 'empreiteiro' }), false);
    assert.equal(perfilAdministrador({ role: 'admin', adminEscopo: 'global' }), 'admin-plataforma');
  });

  it('bloqueia desativar a si mesmo e o último superadmin', () => {
    const su = { id: 's1', role: 'superadmin' };
    assert.equal(bloqueioAtivacao(su, { id: 's1', role: 'superadmin' }, false, 3), 'proprio-usuario');
    assert.equal(bloqueioAtivacao(su, { id: 's2', role: 'superadmin' }, false, 0), 'ultimo-superadmin');
    assert.equal(bloqueioAtivacao(su, { id: 's2', role: 'superadmin' }, false, 1), null);
    assert.equal(bloqueioAtivacao(su, { id: 'a1', role: 'admin', adminEscopo: 'xgestao' }, false, 0), null);
    assert.equal(bloqueioAtivacao(su, { id: 'a2', role: 'admin', adminEscopo: 'global' }, false, 1), 'fora-do-xgestao');
    assert.equal(bloqueioAtivacao({ id: 'a1', role: 'admin' }, { id: 'a3', role: 'admin', adminEscopo: 'xgestao' }, true, 1), 'sem-permissao');
    // Reativar a própria conta não é bloqueado pela regra de "si mesmo".
    assert.equal(bloqueioAtivacao(su, { id: 's1', role: 'superadmin' }, true, 0), null);
  });

  it('a página e a API novas ficam dentro do escopo xgestão; as da plataforma não', () => {
    assert.equal(adminEscopoPodeAcessar('xgestao', '/admin/xgestao/configuracoes'), true);
    assert.equal(adminEscopoPodeAcessar('xgestao', '/api/admin/xgestao/administradores'), true);
    assert.equal(adminEscopoPodeAcessar('xgestao', '/api/admin/xgestao/administradores/x/ativo'), true);
    assert.equal(adminEscopoPodeAcessar('xgestao', '/admin/configuracoes'), false);
    assert.equal(adminEscopoPodeAcessar('xgestao', '/api/admin/usuarios'), false);
  });
});

describe('valor dos cards do xgestão', () => {
  it('mantém o tamanho de sempre até centenas de milhares e reduz em milhões e bilhões', () => {
    assert.equal(classeTamanhoValor(12), 'text-3xl');
    assert.equal(classeTamanhoValor(formatCurrency(999_999.99)), 'text-3xl');
    assert.equal(classeTamanhoValor(formatCurrency(5_000_000)), 'text-2xl');
    assert.equal(classeTamanhoValor(formatCurrency(999_999_999.99)), 'text-2xl');
    assert.equal(classeTamanhoValor(formatCurrency(5_000_000_000)), 'text-xl');
    assert.equal(classeTamanhoValor(formatCurrency(5_000_000_000), true), 'text-lg');
  });
});

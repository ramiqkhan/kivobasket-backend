const authService = require('../../services/auth.service');
const S = require('../../serializers');
const { ok } = require('../../utils/response');

const login = async (req, res) => ok(res, await authService.login(req.body.email, req.body.password));
const me = async (req, res) => ok(res, S.adminUser(req.admin));
const changePassword = async (req, res) => {
  await authService.changePassword(req.admin._id, req.body.current_password, req.body.new_password);
  ok(res, { ok: true });
};

module.exports = { login, me, changePassword };
